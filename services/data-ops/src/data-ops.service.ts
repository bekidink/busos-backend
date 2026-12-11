import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService, type PeerRoute, type PeerStop } from './peers.service.js';
import { parseCsv, toCsv } from './csv.js';
import { env } from './config.js';
import { IMPORT_TYPES, type ExportType, type ImportRowsQueryDto, type ImportType, type PreviewImportDto } from './data-ops.dto.js';

/** One column-name -> raw-string-value row, as parsed from CSV (see csv.ts). */
type RawRow = Record<string, string>;

/**
 * 'routes' CSV format - ONE ROW PER (route, stop, sequence) TUPLE.
 *
 * Unlike 'stops'/'fares' (one row = one target record), network's Route requires a nested,
 * ordered `stops: string[]` array (min 2) - see services/network/src/network.dto.ts's
 * CreateRouteDto / its `@ArrayMinSize(2)`. That doesn't fit a flat single-row model, so a route
 * is instead expressed as a GROUP of rows that all share the same `routeCode`; each row names
 * one stop at one position in that route. Columns:
 *
 *   routeCode              required, matches network's Route.code - same value on every row
 *                          of the group. Also the create-only dedupe key: a routeCode that
 *                          already exists for the tenant makes the WHOLE group invalid.
 *   routeName              required, the Route.name to create - only needs to be given once per
 *                          group (first non-blank value found is used; blank on repeat rows is
 *                          fine).
 *   stopSequence           required integer, this row's position within the route. Values only
 *                          need to sort correctly relative to the group's other rows (e.g.
 *                          1,2,3 or 10,20,30 both work) - they are NOT stored as-is; network
 *                          assigns the final 0-based sequence from array order once sorted.
 *   stopCode               required. IMPORTANT: network's Stop model has no dedicated "code"
 *                          column (only Route does) - so `stopCode` here is matched against the
 *                          tenant's existing Stop.name (exact, trimmed match). Stop names should
 *                          be unique per tenant for this to be unambiguous.
 *   distanceFromOriginKm   optional, non-negative integer, defaults to 0 if blank (matches
 *                          CreateRouteDto's RouteStopInputDto, which is `@IsInt()`, not float,
 *                          despite the underlying column being a Prisma Float).
 *   offsetMinutes          optional, non-negative integer, defaults to 0 if blank.
 *
 * Example (2 rows -> 1 route):
 *   routeCode,routeName,stopSequence,stopCode,distanceFromOriginKm,offsetMinutes
 *   R1,Addis-Adama Express,1,Addis Bole Station,0,0
 *   R1,Addis-Adama Express,2,Adama Main Terminal,99,90
 *
 * See GET /data-ops/import-formats/routes for this same description served at runtime, and
 * DataOpsService.export()'s 'routes' branch for the exact inverse (export emits this same shape).
 */
const ROUTES_CSV_COLUMNS = ['routeCode', 'routeName', 'stopSequence', 'stopCode', 'distanceFromOriginKm', 'offsetMinutes'] as const;

/**
 * One raw (not-yet-resolved) CSV row belonging to a route group - see ROUTES_CSV_COLUMNS above.
 * Exported only because it ends up in preview()'s inferred return type (invalidRowsSample for a
 * 'routes' job) and this package emits declarations - not meant for use outside this file.
 */
export interface RouteCsvRow {
  stopSequence: string;
  stopCode: string;
  distanceFromOriginKm: string;
  offsetMinutes: string;
}

/** All of one route's raw CSV rows, grouped by routeCode - see groupRouteRows(). */
interface RouteGroup {
  /** '' only for a row that had no routeCode at all - see groupRouteRows(); always invalid. */
  routeCode: string;
  routeName: string;
  rows: RouteCsvRow[];
}

/**
 * The shape persisted as ImportRowResult.rawData for a 'routes' job - one GROUP's raw data (not
 * one CSV row), still as raw strings exactly as parsed (same convention as 'stops'/'fares' rows -
 * see ImportRowResult's schema comment) so the commit step re-parses/re-resolves fresh, and staff
 * can see exactly what they uploaded.
 */
type RouteGroupRawData = { routeCode: string; routeName: string; stops: RouteCsvRow[] };

interface RowValidation {
  errors: string[];
  /** Only set when errors is empty - the values the commit step will actually send upstream. */
  resolved?: Record<string, unknown>;
  /** false only for a "fares" row whose route already has an active FareRule (pricing upserts). */
  willCreate: boolean;
}

@Injectable()
export class DataOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  // --- Preview ----------------------------------------------------------

  async preview(tenantId: string, dto: PreviewImportDto, createdByUserId: string) {
    const { header, rows } = parseCsv(dto.csvContent);
    if (rows.length === 0) {
      throw badRequest('empty_csv', 'The CSV has no data rows (only a header, or nothing at all).');
    }

    // 'routes' needs grouped (not per-row) validation and different totalRows/validRows/
    // invalidRows counting semantics - see previewRoutes()'s own doc comment. Kept as an early,
    // fully separate branch so the 'stops'/'fares' code below is completely untouched.
    if (dto.importType === 'routes') {
      return this.previewRoutes(tenantId, dto, rows, header, createdByUserId);
    }

    // Reference data fetched once up front, not per row.
    const routesByCode = dto.importType === 'fares' ? await this.routesByCode(tenantId) : null;
    const existingFareRouteIds =
      dto.importType === 'fares' ? new Set((await this.peers.listFareRules(tenantId)).filter((f) => f.active).map((f) => f.routeId)) : null;

    const validations = rows.map((row) => this.validateRow(dto.importType, row, { routesByCode, existingFareRouteIds }));

    const validRows = validations.filter((v) => v.errors.length === 0).length;
    const invalidRows = validations.length - validRows;

    const job = await this.prisma.importJob.create({
      data: {
        tenantId,
        importType: dto.importType,
        status: 'PREVIEW',
        rawFileName: dto.fileName ?? `${dto.importType}-import.csv`,
        totalRows: rows.length,
        validRows,
        invalidRows,
        createdByUserId,
        rows: {
          create: rows.map((row, i) => ({
            rowNumber: i + 1,
            rawData: row,
            isValid: validations[i]!.errors.length === 0,
            validationErrors: validations[i]!.errors.length ? validations[i]!.errors : undefined,
            willCreate: validations[i]!.willCreate,
          })),
        },
      },
    });

    const sampleSize = env.PREVIEW_INVALID_ROWS_SAMPLE;
    const invalidSample = rows
      .map((row, i) => ({ rowNumber: i + 1, row, errors: validations[i]!.errors }))
      .filter((r) => r.errors.length > 0)
      .slice(0, sampleSize)
      .map((r) => ({ rowNumber: r.rowNumber, rawData: r.row, errors: r.errors }));

    return {
      importJobId: job.id,
      importType: job.importType,
      status: job.status,
      header,
      summary: { totalRows: rows.length, validRows, invalidRows },
      invalidRowsSample: invalidSample,
      invalidRowsSampleTruncated: invalidRows > invalidSample.length,
    };
  }

  /**
   * 'routes' preview: groups raw CSV rows by routeCode FIRST (groupRouteRows), validates each
   * resulting GROUP as a whole (validateRouteGroup), then creates exactly one ImportRowResult
   * per GROUP - not per raw CSV row. This is the "keep ImportRowResult, but one entry per route"
   * option (chosen over "one entry per row, sharing one validity") - it needs no ImportJob/
   * ImportRowResult schema change (rawData is already an untyped Json column, happy to hold a
   * group's nested data instead of one flat row) and keeps getJob()'s existing pagination
   * directly meaningful: page N of a 'routes' job's rows is page N of its ROUTES, not an
   * arbitrary slice through the middle of one route's stop list.
   *
   * Counting semantics (deliberately different from 'stops'/'fares', documented here since it's
   * easy to misread otherwise): ImportJob.totalRows/validRows/invalidRows for a 'routes' job
   * count distinct routeCodes (groups), NOT raw CSV rows - a 6-row CSV defining 2 three-stop
   * routes has totalRows=2. Each ImportRowResult.rowNumber is the group's 1-based position in
   * the file (order of first appearance of its routeCode), not a raw CSV line number, and its
   * rawData is a RouteGroupRawData object (`{ routeCode, routeName, stops: [...] }`), not a flat
   * row. A CSV row with a BLANK routeCode cannot be grouped with anything, so it becomes its own
   * singleton group (and is always invalid) rather than silently merging with other blank rows.
   */
  private async previewRoutes(
    tenantId: string,
    dto: PreviewImportDto,
    rows: RawRow[],
    header: string[],
    createdByUserId: string,
  ) {
    const [routesByCode, stopsByName] = await Promise.all([this.routesByCode(tenantId), this.stopsByName(tenantId)]);

    const groups = groupRouteRows(rows);
    const validations = groups.map((g) => this.validateRouteGroup(g, routesByCode, stopsByName));

    const validRows = validations.filter((v) => v.errors.length === 0).length;
    const invalidRows = validations.length - validRows;

    const job = await this.prisma.importJob.create({
      data: {
        tenantId,
        importType: dto.importType,
        status: 'PREVIEW',
        rawFileName: dto.fileName ?? 'routes-import.csv',
        totalRows: groups.length,
        validRows,
        invalidRows,
        createdByUserId,
        rows: {
          create: groups.map((g, i) => {
            const rawData: RouteGroupRawData = { routeCode: g.routeCode, routeName: g.routeName, stops: g.rows };
            return {
              rowNumber: i + 1,
              // RouteGroupRawData is plain JSON-serializable data; Prisma's Json input type just
              // needs a cast through `any` here, same as every other dynamic rawData write below.
              rawData: rawData as any,
              isValid: validations[i]!.errors.length === 0,
              validationErrors: validations[i]!.errors.length ? validations[i]!.errors : undefined,
              willCreate: true, // routes are create-only, same as stops/fares' default
            };
          }),
        },
      },
    });

    const sampleSize = env.PREVIEW_INVALID_ROWS_SAMPLE;
    const invalidSample = groups
      .map((g, i) => ({ rowNumber: i + 1, rawData: { routeCode: g.routeCode, routeName: g.routeName, stops: g.rows }, errors: validations[i]!.errors }))
      .filter((r) => r.errors.length > 0)
      .slice(0, sampleSize);

    return {
      importJobId: job.id,
      importType: job.importType,
      status: job.status,
      header,
      summary: { totalRows: groups.length, validRows, invalidRows },
      invalidRowsSample: invalidSample,
      invalidRowsSampleTruncated: invalidRows > invalidSample.length,
    };
  }

  /**
   * Validates one route GROUP (all CSV rows sharing a routeCode) as a whole:
   *  - routeCode/routeName required; routeCode must not already exist for the tenant
   *    (create-only, same policy as 'stops'/'fares').
   *  - every row needs an integer stopSequence (unique within the group) and a stopCode that
   *    resolves to an existing tenant Stop (matched against Stop.name - see the ROUTES_CSV_
   *    COLUMNS doc comment for why there's no dedicated "code" column to match against), plus
   *    optional non-negative integer distanceFromOriginKm/offsetMinutes (default 0).
   *  - at least 2 resolved stops overall (mirrors network's CreateRouteDto @ArrayMinSize(2)).
   * Returns the ordered, resolved stop array (sorted by stopSequence) on success.
   */
  private validateRouteGroup(
    group: RouteGroup,
    routesByCode: Map<string, PeerRoute>,
    stopsByName: Map<string, PeerStop>,
  ): { errors: string[]; resolved?: { name: string; code: string; stops: { stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[] } } {
    const errors: string[] = [];
    const routeCode = group.routeCode;
    const routeName = group.routeName;

    if (!routeCode) errors.push('routeCode: required');
    if (!routeName) errors.push('routeName: required');
    if (routeCode && routesByCode.has(routeCode)) {
      errors.push(`routeCode: a route with code "${routeCode}" already exists for this tenant (routes import is create-only)`);
    }

    const seenSequences = new Set<number>();
    const seenStopIds = new Set<string>();
    const ordered: { sequence: number; stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[] = [];

    group.rows.forEach((row, idx) => {
      const n = idx + 1; // 1-based position within this route's own rows, for readable error messages
      if (!row.stopSequence) {
        errors.push(`stop #${n}: stopSequence required`);
        return;
      }
      const sequence = Number(row.stopSequence);
      if (!Number.isInteger(sequence)) {
        errors.push(`stop #${n}: stopSequence must be an integer`);
        return;
      }
      if (seenSequences.has(sequence)) {
        errors.push(`stop #${n}: duplicate stopSequence ${sequence} within route "${routeCode}"`);
        return;
      }

      if (!row.stopCode) {
        errors.push(`stop #${n}: stopCode required`);
        return;
      }
      const stop = stopsByName.get(row.stopCode);
      if (!stop) {
        errors.push(`stop #${n}: no stop named "${row.stopCode}" exists for this tenant`);
        return;
      }
      if (seenStopIds.has(stop.id)) {
        errors.push(`stop #${n}: stop "${row.stopCode}" is listed more than once in route "${routeCode}"`);
        return;
      }

      let distanceFromOriginKm = 0;
      if (row.distanceFromOriginKm) {
        distanceFromOriginKm = Number(row.distanceFromOriginKm);
        if (!Number.isInteger(distanceFromOriginKm) || distanceFromOriginKm < 0) {
          errors.push(`stop #${n}: distanceFromOriginKm must be a non-negative integer`);
          return;
        }
      }
      let offsetMinutes = 0;
      if (row.offsetMinutes) {
        offsetMinutes = Number(row.offsetMinutes);
        if (!Number.isInteger(offsetMinutes) || offsetMinutes < 0) {
          errors.push(`stop #${n}: offsetMinutes must be a non-negative integer`);
          return;
        }
      }

      seenSequences.add(sequence);
      seenStopIds.add(stop.id);
      ordered.push({ sequence, stopId: stop.id, distanceFromOriginKm, offsetMinutes });
    });

    if (errors.length === 0 && ordered.length < 2) {
      errors.push(`route must reference at least 2 stops (found ${ordered.length})`);
    }

    if (errors.length > 0) return { errors };

    ordered.sort((a, b) => a.sequence - b.sequence);
    return {
      errors,
      resolved: {
        name: routeName,
        code: routeCode,
        stops: ordered.map(({ stopId, distanceFromOriginKm, offsetMinutes }) => ({ stopId, distanceFromOriginKm, offsetMinutes })),
      },
    };
  }

  private validateRow(
    importType: ImportType,
    row: RawRow,
    ctx: { routesByCode: Map<string, PeerRoute> | null; existingFareRouteIds: Set<string> | null },
  ): RowValidation {
    if (importType === 'stops') return this.validateStopsRow(row);
    return this.validateFaresRow(row, ctx.routesByCode!, ctx.existingFareRouteIds!);
  }

  private validateStopsRow(row: RawRow): RowValidation {
    const errors: string[] = [];
    const name = (row.name ?? '').trim();
    const city = (row.city ?? '').trim();
    if (!name) errors.push('name: required');
    if (!city) errors.push('city: required');

    let latitude: number | undefined;
    let longitude: number | undefined;
    const rawLat = (row.latitude ?? '').trim();
    const rawLng = (row.longitude ?? '').trim();
    if (rawLat !== '') {
      latitude = Number(rawLat);
      if (!Number.isFinite(latitude)) errors.push('latitude: must be a number');
    }
    if (rawLng !== '') {
      longitude = Number(rawLng);
      if (!Number.isFinite(longitude)) errors.push('longitude: must be a number');
    }

    if (errors.length > 0) return { errors, willCreate: true };
    return { errors, willCreate: true, resolved: { name, city, latitude, longitude } };
  }

  private validateFaresRow(row: RawRow, routesByCode: Map<string, PeerRoute>, existingFareRouteIds: Set<string>): RowValidation {
    const errors: string[] = [];
    const routeCode = (row.routeCode ?? '').trim();
    if (!routeCode) errors.push('routeCode: required');

    let route: PeerRoute | undefined;
    if (routeCode) {
      route = routesByCode.get(routeCode);
      if (!route) errors.push(`routeCode: no route with code "${routeCode}" exists for this tenant`);
    }

    const rawBase = (row.baseFareCents ?? '').trim();
    let baseFareCents: number | undefined;
    if (!rawBase) {
      errors.push('baseFareCents: required');
    } else {
      baseFareCents = Number(rawBase);
      if (!Number.isInteger(baseFareCents) || baseFareCents < 0) errors.push('baseFareCents: must be a non-negative integer');
    }

    const rawPerKm = (row.perKmCents ?? '').trim();
    let perKmCents: number | undefined;
    if (rawPerKm !== '') {
      perKmCents = Number(rawPerKm);
      if (!Number.isInteger(perKmCents) || perKmCents < 0) errors.push('perKmCents: must be a non-negative integer');
    }

    if (errors.length > 0) return { errors, willCreate: true };
    return {
      errors,
      willCreate: !existingFareRouteIds.has(route!.id),
      resolved: { routeId: route!.id, baseFareCents: baseFareCents!, perKmCents },
    };
  }

  private async routesByCode(tenantId: string): Promise<Map<string, PeerRoute>> {
    const routes = await this.peers.listRoutes(tenantId);
    return new Map(routes.map((r) => [r.code, r]));
  }

  /**
   * Stop.name -> Stop, for resolving 'routes' CSV `stopCode` cells (see ROUTES_CSV_COLUMNS doc
   * comment: network's Stop model has no dedicated "code" column, so name is used instead). If a
   * tenant has two stops with the same name, the later one from listStops() wins here - a
   * limitation of matching by name rather than a stable id, called out instead of hidden.
   */
  private async stopsByName(tenantId: string): Promise<Map<string, PeerStop>> {
    const stops = await this.peers.listStops(tenantId);
    return new Map(stops.map((s) => [s.name, s]));
  }

  // --- Read ---------------------------------------------------------------

  async getJob(tenantId: string, importJobId: string, pagination: ImportRowsQueryDto) {
    const job = await this.prisma.importJob.findFirst({ where: { id: importJobId, tenantId } });
    if (!job) throw notFound('Import job');

    const [rows, total] = await Promise.all([
      this.prisma.importRowResult.findMany({
        where: { importJobId },
        orderBy: { rowNumber: 'asc' },
        skip: (pagination.page - 1) * pagination.limit,
        take: pagination.limit,
      }),
      this.prisma.importRowResult.count({ where: { importJobId } }),
    ]);

    return {
      job,
      rows: { items: rows, meta: { page: pagination.page, limit: pagination.limit, total } },
    };
  }

  // --- Commit ---------------------------------------------------------------

  async commit(tenantId: string, importJobId: string) {
    const job = await this.prisma.importJob.findFirst({ where: { id: importJobId, tenantId } });
    if (!job) throw notFound('Import job');
    if (job.status !== 'PREVIEW') throw conflict('invalid_status', `Import job is ${job.status}, not PREVIEW; it cannot be committed again.`);

    // 'routes' rows are route GROUPS, not flat rows (see previewRoutes()) - handled by its own
    // method entirely so the 'stops'/'fares' commit logic below is completely untouched.
    if (job.importType === 'routes') {
      return this.commitRoutes(tenantId, job);
    }

    const validRows = await this.prisma.importRowResult.findMany({
      where: { importJobId, isValid: true },
      orderBy: { rowNumber: 'asc' },
    });

    // Fetch resolution context fresh (routes may have changed since preview).
    const routesByCode = job.importType === 'fares' ? await this.routesByCode(tenantId) : null;

    let created = 0;
    let failedAtCommit = 0;
    const failures: { rowNumber: number; message: string }[] = [];

    for (const row of validRows) {
      const raw = row.rawData as RawRow;
      const outcome =
        job.importType === 'stops'
          ? await this.commitStopRow(tenantId, raw)
          : await this.commitFareRow(tenantId, raw, routesByCode!);

      if (outcome.ok) {
        created += 1;
      } else {
        failedAtCommit += 1;
        failures.push({ rowNumber: row.rowNumber, message: outcome.message });
        await this.prisma.importRowResult.update({
          where: { id: row.id },
          data: { validationErrors: [...(asStringArray(row.validationErrors)), `commit failed: ${outcome.message}`] },
        });
      }
    }

    const skippedInvalid = job.totalRows - validRows.length;

    await this.prisma.importJob.update({
      where: { id: job.id },
      data: { status: 'COMMITTED', committedAt: new Date() },
    });

    return {
      importJobId: job.id,
      status: 'COMMITTED' as const,
      created,
      failedAtCommit,
      skippedInvalid,
      failures,
    };
  }

  private async commitStopRow(tenantId: string, raw: RawRow) {
    const latitude = raw.latitude?.trim() ? Number(raw.latitude) : undefined;
    const longitude = raw.longitude?.trim() ? Number(raw.longitude) : undefined;
    return this.peers.createStop(tenantId, { name: raw.name!.trim(), city: raw.city!.trim(), latitude, longitude });
  }

  private async commitFareRow(tenantId: string, raw: RawRow, routesByCode: Map<string, PeerRoute>) {
    const route = routesByCode.get(raw.routeCode!.trim());
    if (!route) return { ok: false as const, message: `route code "${raw.routeCode}" no longer exists` };
    const perKmCents = raw.perKmCents?.trim() ? Number(raw.perKmCents) : undefined;
    return this.peers.createFareRule(tenantId, { routeId: route.id, baseFareCents: Number(raw.baseFareCents), perKmCents });
  }

  /**
   * 'routes' commit - mirrors the 'stops'/'fares' commit() body above (same create-only policy,
   * same per-row failure bookkeeping) but each ImportRowResult IS one route group already (see
   * previewRoutes()), so there is exactly one PeersService.createRoute call per valid row, not
   * one call per CSV line.
   */
  private async commitRoutes(tenantId: string, job: { id: string; totalRows: number }) {
    const validRows = await this.prisma.importRowResult.findMany({
      where: { importJobId: job.id, isValid: true },
      orderBy: { rowNumber: 'asc' },
    });

    // Fetch resolution context fresh (routes/stops may have changed since preview).
    const [routesByCode, stopsByName] = await Promise.all([this.routesByCode(tenantId), this.stopsByName(tenantId)]);

    let created = 0;
    let failedAtCommit = 0;
    const failures: { rowNumber: number; message: string }[] = [];

    for (const row of validRows) {
      const raw = row.rawData as unknown as RouteGroupRawData;
      const outcome = await this.commitRouteGroup(tenantId, raw, routesByCode, stopsByName);

      if (outcome.ok) {
        created += 1;
      } else {
        failedAtCommit += 1;
        failures.push({ rowNumber: row.rowNumber, message: outcome.message });
        await this.prisma.importRowResult.update({
          where: { id: row.id },
          data: { validationErrors: [...(asStringArray(row.validationErrors)), `commit failed: ${outcome.message}`] },
        });
      }
    }

    const skippedInvalid = job.totalRows - validRows.length;

    await this.prisma.importJob.update({
      where: { id: job.id },
      data: { status: 'COMMITTED', committedAt: new Date() },
    });

    return {
      importJobId: job.id,
      status: 'COMMITTED' as const,
      created,
      failedAtCommit,
      skippedInvalid,
      failures,
    };
  }

  private async commitRouteGroup(
    tenantId: string,
    raw: RouteGroupRawData,
    routesByCode: Map<string, PeerRoute>,
    stopsByName: Map<string, PeerStop>,
  ) {
    if (routesByCode.has(raw.routeCode)) {
      return { ok: false as const, message: `route code "${raw.routeCode}" already exists (created by another import/edit since preview)` };
    }

    const ordered = [...raw.stops].sort((a, b) => Number(a.stopSequence) - Number(b.stopSequence));
    const stops: { stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[] = [];
    for (const s of ordered) {
      const stop = stopsByName.get(s.stopCode);
      if (!stop) return { ok: false as const, message: `stop "${s.stopCode}" no longer exists for this tenant` };
      stops.push({
        stopId: stop.id,
        distanceFromOriginKm: s.distanceFromOriginKm ? Number(s.distanceFromOriginKm) : 0,
        offsetMinutes: s.offsetMinutes ? Number(s.offsetMinutes) : 0,
      });
    }
    if (stops.length < 2) {
      return { ok: false as const, message: `fewer than 2 stops resolved (${stops.length}) at commit time` };
    }

    return this.peers.createRoute(tenantId, { name: raw.routeName, code: raw.routeCode, stops });
  }

  // --- Discard ---------------------------------------------------------------

  async discard(tenantId: string, importJobId: string) {
    const job = await this.prisma.importJob.findFirst({ where: { id: importJobId, tenantId } });
    if (!job) throw notFound('Import job');
    if (job.status !== 'PREVIEW') throw conflict('invalid_status', `Import job is ${job.status}, not PREVIEW; it cannot be discarded.`);
    await this.prisma.importJob.update({ where: { id: job.id }, data: { status: 'DISCARDED' } });
    return { importJobId: job.id, status: 'DISCARDED' as const };
  }

  // --- Export ---------------------------------------------------------------

  async export(tenantId: string, exportType: ExportType): Promise<{ fileName: string; csv: string }> {
    if (exportType === 'stops') {
      const stops = await this.peers.listStops(tenantId);
      const csv = toCsv(
        ['name', 'city', 'latitude', 'longitude'],
        stops.map((s) => ({ name: s.name, city: s.city, latitude: s.latitude ?? '', longitude: s.longitude ?? '' })),
      );
      return { fileName: 'stops-export.csv', csv };
    }

    if (exportType === 'routes') {
      return this.exportRoutes(tenantId);
    }

    const [fareRules, routes] = await Promise.all([this.peers.listFareRules(tenantId), this.peers.listRoutes(tenantId)]);
    const routeById = new Map(routes.map((r) => [r.id, r]));
    const csv = toCsv(
      ['routeCode', 'baseFareCents', 'perKmCents', 'active'],
      fareRules.map((f) => ({
        routeCode: routeById.get(f.routeId)?.code ?? f.routeId,
        baseFareCents: f.baseFareCents,
        perKmCents: f.perKmCents,
        active: f.active,
      })),
    );
    return { fileName: 'fares-export.csv', csv };
  }

  /**
   * Inverse of the 'routes' import: one CSV row per (route, stop, sequence) tuple, same
   * ROUTES_CSV_COLUMNS shape as import, so export -> import round-trips unchanged. `stopCode` is
   * emitted as the stop's name (see import side's doc comment on why) and `stopSequence` is the
   * route's actual stored 0-based RouteStop.sequence (not reconstructed).
   */
  private async exportRoutes(tenantId: string): Promise<{ fileName: string; csv: string }> {
    const routes = await this.peers.listRoutes(tenantId); // includes nested, sequence-ordered stops - see PeerRoute.stops
    const csvRows: Record<string, unknown>[] = [];
    for (const route of routes) {
      for (const rs of route.stops ?? []) {
        csvRows.push({
          routeCode: route.code,
          routeName: route.name,
          stopSequence: rs.sequence,
          stopCode: rs.stop.name,
          distanceFromOriginKm: rs.distanceFromOriginKm,
          offsetMinutes: rs.offsetMinutes,
        });
      }
    }
    const csv = toCsv([...ROUTES_CSV_COLUMNS], csvRows);
    return { fileName: 'routes-export.csv', csv };
  }

  // --- Import format helper (GET /data-ops/import-formats/:importType) ----------------------

  getImportFormat(importType: string) {
    if (!IMPORT_TYPES.includes(importType as ImportType)) {
      throw badRequest('unknown_import_type', `Unknown import type "${importType}". Supported: ${IMPORT_TYPES.join(', ')}.`);
    }
    return IMPORT_FORMATS[importType as ImportType];
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

/**
 * Groups raw CSV rows by trimmed routeCode, preserving the order each routeCode first appears
 * in the file. A row with a BLANK routeCode gets its own singleton group (keyed uniquely by row
 * index) rather than merging with other blank-routeCode rows - see previewRoutes()'s doc comment.
 */
function groupRouteRows(rows: RawRow[]): RouteGroup[] {
  const groups = new Map<string, RouteGroup>();
  rows.forEach((row, i) => {
    const routeCode = (row.routeCode ?? '').trim();
    const key = routeCode || `__blank_routeCode_row_${i}__`;
    const csvRow: RouteCsvRow = {
      stopSequence: (row.stopSequence ?? '').trim(),
      stopCode: (row.stopCode ?? '').trim(),
      distanceFromOriginKm: (row.distanceFromOriginKm ?? '').trim(),
      offsetMinutes: (row.offsetMinutes ?? '').trim(),
    };
    const routeName = (row.routeName ?? '').trim();

    let group = groups.get(key);
    if (!group) {
      group = { routeCode, routeName, rows: [] };
      groups.set(key, group);
    } else if (!group.routeName && routeName) {
      group.routeName = routeName; // first non-blank routeName wins, in case only one row bothered to set it
    }
    group.rows.push(csvRow);
  });
  return [...groups.values()];
}

/** Plain-text description of each import type's expected CSV columns - see data-ops.controller.ts's GET /data-ops/import-formats/:importType. */
const IMPORT_FORMATS: Record<ImportType, { importType: ImportType; columns: string[]; description: string; example: string[] }> = {
  stops: {
    importType: 'stops',
    columns: ['name', 'city', 'latitude', 'longitude'],
    description: 'One row per Stop. name/city required; latitude/longitude optional.',
    example: ['name,city,latitude,longitude', 'Addis Bole Station,Addis Ababa,8.9806,38.7578'],
  },
  fares: {
    importType: 'fares',
    columns: ['routeCode', 'baseFareCents', 'perKmCents'],
    description:
      'One row per FareRule, referencing an existing route by routeCode. baseFareCents required; perKmCents optional. ' +
      'Upserts by route (an existing active fare rule for that route is updated, not duplicated).',
    example: ['routeCode,baseFareCents,perKmCents', 'R1,5000,150'],
  },
  routes: {
    importType: 'routes',
    columns: [...ROUTES_CSV_COLUMNS],
    description:
      'One row per (route, stop, sequence) tuple - multiple rows sharing the same routeCode collectively define one ' +
      "route's ordered stop list (min 2 stops). routeCode/routeName/stopSequence/stopCode required; " +
      'distanceFromOriginKm/offsetMinutes optional (default 0, non-negative integers). stopCode is matched against an ' +
      "existing Stop's name for this tenant (network's Stop model has no separate code column). Create-only: a " +
      'routeCode that already exists for the tenant makes the whole route invalid. Preview/commit counts routes ' +
      '(distinct routeCodes), not raw CSV rows.',
    example: [
      'routeCode,routeName,stopSequence,stopCode,distanceFromOriginKm,offsetMinutes',
      'R1,Addis-Adama Express,1,Addis Bole Station,0,0',
      'R1,Addis-Adama Express,2,Adama Main Terminal,99,90',
    ],
  },
};

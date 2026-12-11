import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseOrderLineDto {
  @IsString()
  description!: string;

  @IsInt()
  @IsPositive()
  quantity!: number;

  @IsInt()
  @Min(0)
  unitCostCents!: number;
}

export class CreatePurchaseOrderDto {
  @IsUUID()
  supplierId!: string;

  /** Optional - set only when this PO is being raised from an already-APPROVED Requisition. */
  @IsOptional()
  @IsUUID()
  requisitionId?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  lines!: PurchaseOrderLineDto[];
}

export class GoodsReceiptLineDto {
  @IsUUID()
  purchaseOrderLineId!: string;

  @IsInt()
  @IsPositive()
  quantityReceived!: number;
}

export class CreateGoodsReceiptDto {
  @IsOptional()
  @IsString()
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GoodsReceiptLineDto)
  lines!: GoodsReceiptLineDto[];
}

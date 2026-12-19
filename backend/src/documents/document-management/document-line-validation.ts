import { BadRequestException } from '@nestjs/common';

export function assertValidDocumentLines(
  lines: ReadonlyArray<{
    quantity: number;
    unitPrice: number;
    taxRate?: number | null;
  }>,
) {
  for (const [index, line] of lines.entries()) {
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      !Number.isFinite(line.unitPrice) ||
      line.unitPrice < 0 ||
      (line.taxRate != null &&
        (!Number.isFinite(line.taxRate) || line.taxRate < 0))
    ) {
      throw new BadRequestException(
        `La quantité, le prix unitaire et la TVA de la ligne ${index + 1} doivent être positifs ou nuls (quantité supérieure à zéro).`,
      );
    }
  }
}

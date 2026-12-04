import { lookupDiscount, normalizeCode } from "./discounts.ts";

export type CartItem = {
  sku: string;
  name: string;
  price: number;
  quantity: number;
};

export class Cart {
  items: CartItem[] = [];
  // Normalized code -> percent off; single source of truth for applied discounts.
  private appliedDiscounts = new Map<string, number>();

  addItem(item: CartItem): void {
    if (item.quantity <= 0) {
      throw new Error("quantity must be positive");
    }
    const existing = this.items.find((i) => i.sku === item.sku);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      this.items.push({ ...item });
    }
  }

  removeItem(sku: string): void {
    this.items = this.items.filter((i) => i.sku !== sku);
  }

  applyDiscount(code: string): void {
    const percentOff = lookupDiscount(code);
    if (percentOff === undefined) {
      throw new Error(`invalid discount code: ${code}`);
    }
    const normalized = normalizeCode(code);
    if (this.appliedDiscounts.has(normalized)) {
      return;
    }
    this.appliedDiscounts.set(normalized, percentOff);
  }

  subtotal(): number {
    return this.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  }

  total(): number {
    const percentOff = [...this.appliedDiscounts.values()].reduce((sum, p) => sum + p, 0);
    return this.subtotal() * (1 - percentOff / 100);
  }
}

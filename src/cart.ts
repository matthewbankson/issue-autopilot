import { lookupDiscount } from "./discounts.ts";

export type CartItem = {
  sku: string;
  name: string;
  price: number;
  quantity: number;
};

export class Cart {
  items: CartItem[] = [];
  discounts: number[] = [];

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

  updateQuantity(sku: string, quantity: number): void {
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new Error("quantity must be a non-negative integer");
    }
    const existing = this.items.find((i) => i.sku === sku);
    if (!existing) {
      throw new Error(`item not in cart: ${sku}`);
    }
    if (quantity === 0) {
      this.removeItem(sku);
    } else {
      existing.quantity = quantity;
    }
  }

  applyDiscount(code: string): void {
    const percentOff = lookupDiscount(code);
    if (percentOff === undefined) {
      throw new Error(`invalid discount code: ${code}`);
    }
    this.discounts.push(percentOff);
  }

  subtotal(): number {
    return this.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  }

  total(): number {
    const percentOff = this.discounts.reduce((sum, p) => sum + p, 0);
    return this.subtotal() * (1 - percentOff / 100);
  }
}

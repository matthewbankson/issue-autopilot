import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

describe("Cart duplicate discount codes", () => {
  it("counts a discount code only once when applied repeatedly", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("SAVE10");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("treats codes differing only by case or whitespace as the same code", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount(" save10 ");
    expect(cart.total()).toBeCloseTo(90);
  });
});

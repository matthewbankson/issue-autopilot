import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

describe("Cart duplicate discount codes", () => {
  it("counts a code only once when applied twice", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("SAVE10");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("treats differently-cased/padded variants as the same code", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount(" save10 ");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("still stacks different codes", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("WELCOME5");
    expect(cart.total()).toBeCloseTo(85);
  });
});

import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

describe("Cart discount stacking", () => {
  it("counts the same code only once", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("SAVE10");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("treats differently-formatted spellings of a code as the same code", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount(" save10 ");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("still stacks distinct codes", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("WELCOME5");
    expect(cart.total()).toBeCloseTo(85);
  });
});

import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

describe("Cart.updateQuantity validation", () => {
  it("rejects integers above MAX_SAFE_INTEGER", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 10, quantity: 1 });
    expect(() => cart.updateQuantity("A", Number.MAX_SAFE_INTEGER + 1)).toThrow(
      "quantity must be a non-negative integer",
    );
  });

  it("reports the quantity error before the unknown sku error", () => {
    const cart = new Cart();
    expect(() => cart.updateQuantity("missing", -1)).toThrow(
      "quantity must be a non-negative integer",
    );
  });
});

import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

function makeCart(): Cart {
  const cart = new Cart();
  cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 2 });
  cart.addItem({ sku: "B", name: "Tee", price: 20, quantity: 1 });
  return cart;
}

describe("Cart.updateQuantity", () => {
  it("replaces the old quantity instead of adding to it", () => {
    const cart = makeCart();
    cart.updateQuantity("A", 5);
    expect(cart.items.find((i) => i.sku === "A")?.quantity).toBe(5);
  });

  it("removes the item when quantity is 0", () => {
    const cart = makeCart();
    cart.updateQuantity("A", 0);
    expect(cart.items.map((i) => i.sku)).toEqual(["B"]);
  });

  it("throws on negative quantity and leaves the cart unchanged", () => {
    const cart = makeCart();
    expect(() => cart.updateQuantity("A", -1)).toThrow();
    expect(cart.items.find((i) => i.sku === "A")?.quantity).toBe(2);
  });

  it("throws on non-integer quantity and leaves the cart unchanged", () => {
    const cart = makeCart();
    expect(() => cart.updateQuantity("A", 1.5)).toThrow();
    expect(() => cart.updateQuantity("A", NaN)).toThrow();
    expect(cart.items.find((i) => i.sku === "A")?.quantity).toBe(2);
  });

  it("throws when the sku is not in the cart", () => {
    const cart = makeCart();
    expect(() => cart.updateQuantity("Z", 3)).toThrow();
    expect(cart.items).toHaveLength(2);
  });

  it("is reflected in subtotal and total", () => {
    const cart = makeCart();
    cart.updateQuantity("A", 5);
    expect(cart.subtotal()).toBeCloseTo(80);
    expect(cart.total()).toBeCloseTo(80);
  });
});

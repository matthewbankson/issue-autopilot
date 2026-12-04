import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

function makeCart(): Cart {
  const cart = new Cart();
  cart.addItem({ sku: "A", name: "Mug", price: 10, quantity: 2 });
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

  it("throws on negative or non-integer quantities and leaves the cart unchanged", () => {
    const cart = makeCart();
    for (const q of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => cart.updateQuantity("A", q)).toThrow();
    }
    expect(cart.items.find((i) => i.sku === "A")?.quantity).toBe(2);
    expect(cart.items).toHaveLength(2);
  });

  it("throws when the sku is not in the cart", () => {
    const cart = makeCart();
    expect(() => cart.updateQuantity("Z", 3)).toThrow();
    expect(() => cart.updateQuantity("Z", 0)).toThrow();
  });

  it("reflects the new quantity in subtotal and total", () => {
    const cart = makeCart();
    cart.applyDiscount("SAVE10");
    cart.updateQuantity("A", 5);
    expect(cart.subtotal()).toBeCloseTo(70);
    expect(cart.total()).toBeCloseTo(63);
  });
});

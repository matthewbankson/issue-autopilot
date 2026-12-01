Title: Discount codes can be stacked by applying the same code twice

Applying the same discount code more than once keeps adding its discount.

**Steps to reproduce**
1. Add an item costing $100 to the cart
2. Apply `SAVE10`
3. Apply `SAVE10` again

**Expected:** total is $90 (a code only counts once)
**Actual:** total is $80

Applying a code that's already on the cart should have no further effect.

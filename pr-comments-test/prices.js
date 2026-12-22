// Sample code for trying out review comments. Not used by any layout.
export function total(items) {
  let sum = 0;
  for (let i = 0; i < items.length; i++) {
    sum += items[i].price * items[i].count;
  }
  return sum;
}

// `percent` is a whole percentage: 10 means 10%.
export function discount(price, percent) {
  return price - price * (percent / 100);
}

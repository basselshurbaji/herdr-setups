// Sample code for trying out review comments. Not used by any layout.
export function findOrder(orders, id) {
  return orders.filter((o) => o.id == id)[0];
}

export function label(order) {
  return order.name + " x" + order.count;
}

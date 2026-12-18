export const deliveryCount = 4;
export const deliverySlots = {
  5: ["06:00–08:00", "08:00–12:00"],
  6: ["08:00–14:00"],
};

const localCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Novosibirsk",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function packageTotals(contents, products) {
  const set = products.get(contents.set) ?? null;
  const extras = Object.entries(contents.extras).map(([id, quantity]) => {
    const product = products.get(id);
    return { name: product.name, quantity, total: product.price * quantity };
  });
  const week = set?.price ?? 0;
  const subscription = week * deliveryCount;
  const extrasTotal = extras.reduce((sum, item) => sum + item.total, 0);
  return {
    set,
    extras,
    week,
    subscription,
    extrasTotal,
    total: subscription + extrasTotal,
  };
}

// Keep the bonus calculation in kopecks so half-bonuses remain exact.
export function orderAmounts(packageQuote, orders, useBonuses) {
  const subtotal = packageQuote.total * 100;
  const hasSubscription = orders.some((order) => order.week > 0);
  const balance = orders.reduce((sum, order) => sum + order.earned - order.redeemed, 0);
  const available = packageQuote.week && hasSubscription
    ? Math.max(0, Math.min(balance, Math.floor(subtotal / 10)))
    : 0;
  const redeemed = useBonuses ? available : 0;
  const paid = subtotal - redeemed;
  const earned = packageQuote.week ? Math.floor(paid / 20) : 0;
  return { balance, available, redeemed, paid, earned };
}

export function deliveryDates(day, count, now = new Date()) {
  if (!Object.hasOwn(deliverySlots, day)) return [];
  const today = new Date(`${novosibirskDay(now)}T00:00:00Z`);
  const offset = (Number(day) - today.getUTCDay() + 7) % 7 || 7;

  return Array.from({ length: count }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + offset + index * 7);
    return date.toISOString().slice(0, 10);
  });
}

export function subscriptionActive(dates, now = new Date()) {
  return dates.at(-1) >= novosibirskDay(now);
}

function novosibirskDay(now) {
  const parts = Object.fromEntries(
    localCalendar.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

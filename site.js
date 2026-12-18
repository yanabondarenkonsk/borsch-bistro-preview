import { startCustomerFlow } from "./customer-flow.js";
import { deliveryCount, packageTotals } from "./order-model.mjs";

const storageKey = "borsch-bistro-package-v1";
const rubles = new Intl.NumberFormat("ru-RU");
const params = new URLSearchParams(location.search);
const page = ["account", "checkout", "receipt"].find((name) => name === params.get("page"));
const categories = new Map([
  ["all", "Гастроном"],
  ["sets", "Наборы на неделю"],
  ["borsch", "Борщ"],
  ["bread", "Хлеб"],
  ["milk", "Молоко"],
  ["bakery", "Выпечка"],
]);
const products = new Map(
  Array.from(document.querySelectorAll("[data-item]"), (card) => {
    const priceElement = card.querySelector(".price data");
    const price = Number(priceElement.value);
    priceElement.textContent = money(price);
    return [card.dataset.item, {
      name: card.querySelector("[data-item-name]").textContent,
      kind: card.dataset.kind,
      price,
    }];
  }),
);

const cart = document.querySelector("#cart");
const cartButton = document.querySelector("#open-cart");
const closeCart = document.querySelector("#close-cart");
const cartCount = document.querySelector("#cart-count");
const cartItems = document.querySelector("#cart-items");
const cartEmpty = document.querySelector("#cart-empty");
const cartFilled = document.querySelector("#cart-filled");
const pageStatus = document.querySelector("#status");
const cartStatus = document.querySelector("#cart-status");
const addButtons = [...document.querySelectorAll("[data-add]")];
const disclosures = [...document.querySelectorAll("[data-hover-reveal]")];
const hoverAvailable = matchMedia("(hover: hover) and (pointer: fine)");

let packageContents = readPackage();
let cartOpener = null;
let refreshCheckout = () => {};

function configureView() {
  const category = params.get("category");
  if (!page && !categories.has(category)) return;

  document.body.classList.add("inner-page");
  document.querySelector(".hero").hidden = true;
  document.querySelector("#about").hidden = true;
  const weekly = document.querySelector("#sets");
  const grocery = document.querySelector("#grocery");

  if (page) {
    weekly.hidden = grocery.hidden = document.querySelector(".category-band").hidden = true;
    const view = document.querySelector(`#${page}-view`);
    view.hidden = false;
    document.title = `${view.querySelector("h1").textContent} — Borsch Bistro`;
    return;
  }

  const title = categories.get(category);
  document.body.classList.add("category-page");
  document.querySelector("#category-heading").hidden = false;
  document.querySelector("#category-title").textContent = title;
  document.querySelector("#catalog-parent").hidden = category === "all" || category === "sets";
  document.title = `${title} — Borsch Bistro`;
  weekly.hidden = category !== "sets";
  grocery.hidden = category === "sets";
  weekly.querySelector("#sets-title").hidden = true;
  grocery.querySelector("#grocery-title").hidden = true;
  grocery.classList.toggle("all-products", category === "all");

  const section = category === "sets" ? weekly : grocery;
  section.setAttribute("aria-labelledby", "category-title");
  document.querySelector(`[data-category-link="${category}"]`)?.setAttribute("aria-current", "page");
  for (const card of grocery.querySelectorAll("[data-category]")) {
    card.hidden = category !== "all" && card.dataset.category !== category;
  }
}

function readPackage() {
  const contents = { set: null, extras: {}, revision: null };

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (products.get(saved?.set)?.kind === "set") contents.set = saved.set;
    if (typeof saved?.revision === "string" && /^[a-z0-9-]{12,64}$/i.test(saved.revision)) {
      contents.revision = saved.revision;
    }

    for (const [id, quantity] of Object.entries(saved?.extras ?? {})) {
      if (products.get(id)?.kind === "single" && Number.isSafeInteger(quantity) && quantity > 0) {
        contents.extras[id] = Math.min(quantity, 9999);
      }
    }
  } catch {
    // The package is usable in memory if storage is unavailable or invalid.
  }

  return contents;
}

function savePackage() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(packageContents));
  } catch {
    // Keep the current package available for the rest of the visit.
  }
}

function money(value) {
  return `${rubles.format(value)}\u00a0₽`;
}

function summary() {
  return { ...packageTotals(packageContents, products), revision: packageContents.revision };
}

function clearPackage(revision) {
  if (packageContents.revision !== revision) return;
  packageContents = { set: null, extras: {}, revision: null };
  savePackage();
  renderPackage();
}

function markPackageChanged() {
  packageContents.revision = summary().total
    ? (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)
    : null;
  savePackage();
}

function announce(message) {
  const status = cart.open ? cartStatus : pageStatus;
  status.textContent = message;
}

function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function cartAction(id, action, text, label, className = "icon-button") {
  const button = makeElement("button", text, className);
  button.type = "button";
  button.dataset.cartProduct = id;
  button.dataset.cartAction = action;
  button.setAttribute("aria-label", label);
  return button;
}

function makeCartLine(id, quantity) {
  const product = products.get(id);
  const isSet = product.kind === "set";
  const line = makeElement("li", null, "cart-line");
  const heading = makeElement("div");
  const description = isSet ? `${money(product.price)} за неделю · 4 доставки` : `${money(product.price)} за штуку`;
  heading.append(makeElement("h3", product.name), makeElement("p", description));
  const total = money(product.price * (isSet ? deliveryCount : quantity));
  line.append(heading, makeElement("strong", total));

  const actions = makeElement("div", null, "cart-line-actions");
  if (isSet) {
    actions.append(cartAction(id, "remove", "Убрать набор", `Убрать набор «${product.name}»`, "text-button"));
  } else {
    actions.append(
      cartAction(id, "decrease", "−", `Уменьшить количество «${product.name}»`),
      makeElement("span", rubles.format(quantity), "quantity"),
      cartAction(id, "increase", "+", `Увеличить количество «${product.name}»`),
    );
  }
  line.append(actions);
  return line;
}

function setPriceRow(row, priceElement, value) {
  document.querySelector(row).hidden = value === 0;
  document.querySelector(priceElement).textContent = money(value);
}

function renderPackage() {
  const quote = summary();
  const extras = Object.entries(packageContents.extras);
  const singlesCount = extras.reduce((sum, [, quantity]) => sum + quantity, 0);
  const count = singlesCount + Number(Boolean(quote.set));

  cartCount.textContent = rubles.format(count);
  cartButton.setAttribute("aria-label", `Открыть пакет. Позиций: ${rubles.format(count)}`);
  cartEmpty.hidden = count > 0;
  cartFilled.hidden = count === 0;

  for (const button of addButtons) {
    const product = products.get(button.dataset.add);
    const selected = packageContents.set === button.dataset.add;
    const quantity = packageContents.extras[button.dataset.add];
    button.classList.toggle("is-selected", selected);
    const label = button.querySelector("[data-button-label]");
    label.textContent = "В пакет";
    if (selected) label.textContent = "В пакете";
    if (quantity) label.textContent = `В пакете ${rubles.format(quantity)}`;
    button.setAttribute("aria-label", selected
      ? `Открыть пакет с набором «${product.name}»`
      : `Добавить «${product.name}» в пакет`);
  }

  const lines = extras.map(([id, quantity]) => makeCartLine(id, quantity));
  if (quote.set) lines.unshift(makeCartLine(packageContents.set, 1));
  cartItems.replaceChildren(...lines);

  setPriceRow("#cart-week-row", "#cart-week-price", quote.week);
  setPriceRow("#cart-subscription-row", "#cart-subscription-price", quote.subscription);
  setPriceRow("#cart-extras-row", "#cart-extras-price", quote.extrasTotal);
  document.querySelector("#cart-total").textContent = money(quote.total);
  refreshCheckout();
}

function updateExtra(id, change) {
  const count = (packageContents.extras[id] ?? 0) + change;
  if (count > 0) {
    packageContents.extras[id] = Math.min(count, 9999);
  } else {
    delete packageContents.extras[id];
  }
}

function showPackage(trigger) {
  for (const disclosure of disclosures) disclosure.open = false;
  cartOpener = trigger;
  cart.showModal();
}

cartButton.addEventListener("click", () => showPackage(cartButton));
cartButton.disabled = false;

for (const button of addButtons) {
  button.disabled = false;
  button.addEventListener("click", () => {
    const id = button.dataset.add;
    const product = products.get(id);

    if (id === packageContents.set) {
      showPackage(button);
      return;
    }

    if (product.kind === "set") {
      packageContents.set = id;
    } else {
      updateExtra(id, 1);
    }

    markPackageChanged();
    renderPackage();
    announce(product.kind === "set"
      ? `В пакете набор «${product.name}» на четыре доставки.`
      : `«${product.name}» в пакете. Количество: ${packageContents.extras[id]}.`);
  });
}

closeCart.addEventListener("click", () => cart.close());
cart.addEventListener("click", (event) => {
  if (event.target !== cart) return;
  const bounds = cart.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right) cart.close();
});
cart.addEventListener("close", () => {
  cartStatus.textContent = "";
  if (cartOpener?.getClientRects().length) {
    cartOpener.focus();
  } else if (cartOpener) {
    cartButton.focus();
  }
});
document.querySelector("#cart-go-to-sets").addEventListener("click", () => {
  cartOpener = null;
  cart.close();
});

cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-cart-action]");
  if (!button) return;
  const id = button.dataset.cartProduct;
  const action = button.dataset.cartAction;
  if (action === "remove") {
    packageContents.set = null;
  } else {
    updateExtra(id, action === "increase" ? 1 : -1);
  }

  markPackageChanged();
  renderPackage();
  const replacement = [...cartItems.querySelectorAll("[data-cart-action]")].find((candidate) =>
    candidate.dataset.cartProduct === id && candidate.dataset.cartAction === action,
  );
  (replacement ?? cartItems.querySelector("button") ?? closeCart).focus();

  const quantity = packageContents.extras[id];
  announce(quantity
    ? `«${products.get(id).name}» в пакете. Количество: ${quantity}.`
    : `«${products.get(id).name}» убрали из пакета.`);
});

window.addEventListener("storage", (event) => {
  if (event.key === storageKey || event.key === null) {
    packageContents = readPackage();
    if (!packageContents.revision && summary().total) markPackageChanged();
    renderPackage();
  }
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

for (const disclosure of disclosures) {
  const summary = disclosure.querySelector("summary");
  let openOnHover = false;

  summary.addEventListener("pointerenter", (event) => {
    if (!hoverAvailable.matches || event.pointerType !== "mouse" || disclosure.open) return;
    openOnHover = true;
    disclosure.open = true;
  });

  summary.addEventListener("click", (event) => {
    if (!openOnHover || !disclosure.open) return;
    event.preventDefault();
    openOnHover = false;
  });

  disclosure.addEventListener("pointerleave", () => {
    if (!openOnHover || disclosure.contains(document.activeElement)) return;
    disclosure.open = false;
    openOnHover = false;
  });

  disclosure.addEventListener("toggle", () => {
    if (!disclosure.open) openOnHover = false;
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || cart.open) return;
  for (const disclosure of disclosures) {
    if (!disclosure.open) continue;
    disclosure.open = false;
    if (disclosure.contains(document.activeElement)) disclosure.querySelector("summary").focus();
  }
});

configureView();
if (!packageContents.revision && summary().total) markPackageChanged();
refreshCheckout = startCustomerFlow(page, params, {
  summary,
  clear: clearPackage,
  announce,
  openCart: showPackage,
});
renderPackage();

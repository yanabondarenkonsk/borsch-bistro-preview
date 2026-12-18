import { deliveryCount, deliveryDates, deliverySlots, orderAmounts, subscriptionActive } from "./order-model.mjs";

const accountKey = "borsch-bistro-demo-account-v1";
const sessionKey = "borsch-bistro-demo-session-v1";
const demoPhone = "+7 000 000-00-00";
const demoCode = "246810";
const operatorMessenger = "";
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const displayDate = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "long", timeZone: "UTC",
});
const displayDay = new Intl.DateTimeFormat("ru-RU", { weekday: "long", timeZone: "UTC" });
const id = (name) => document.getElementById(name);

function readAccount() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(accountKey));
  } catch {
    // The demo can start again when browser storage is empty or unavailable.
  }
  const profile = typeof saved?.profile?.givenName === "string" && typeof saved.profile.familyName === "string"
    ? saved.profile : null;
  const addresses = Array.isArray(saved?.addresses)
    ? saved.addresses.filter((address) => typeof address === "string" && address.trim()) : [];
  const orders = Array.isArray(saved?.orders) ? saved.orders.filter(isStoredOrder) : [];
  return { profile, addresses, orders };
}

function isStoredOrder(order) {
  return Boolean(order && typeof order.key === "string" && typeof order.address === "string"
    && [order.week, order.paid, order.earned, order.redeemed].every(Number.isSafeInteger)
    && Array.isArray(order.extras) && order.extras.every((item) =>
      item && typeof item.name === "string" && Number.isSafeInteger(item.total))
    && Array.isArray(order.dates) && order.dates.length > 0 && order.dates.every((date) =>
      typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))));
}

function signedIn() {
  try {
    return sessionStorage.getItem(sessionKey) === "demo";
  } catch {
    return false;
  }
}

function changeMessage(element, message = "") {
  element.textContent = message;
  element.hidden = !message;
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function rubles(value) {
  return `${number.format(value)}\u00a0₽`;
}

function cityAddress(address) {
  return `Новосибирск, ${address}`;
}

function dateList(target, dates) {
  target.replaceChildren(...dates.map((date) => node("li", displayDate.format(new Date(date)))));
}

function appendPrice(list, title, value, total = false) {
  const line = node("div", "", total ? "cart-total" : "");
  line.append(node("dt", title), node("dd", rubles(value)));
  list.append(line);
}

function appendItem(list, name, amount) {
  const line = node("li");
  line.append(node("span", name), node("span", rubles(amount)));
  list.append(line);
}

function addAddress(account, address) {
  if (!account.addresses.includes(address)) account.addresses.push(address);
}

function storeAccount(account, error) {
  try {
    localStorage.setItem(accountKey, JSON.stringify(account));
    changeMessage(error);
    return true;
  } catch {
    changeMessage(error, "Браузер не смог сохранить тестовые данные. Разрешите локальное хранение и попробуйте снова.");
    return false;
  }
}

function buildOrderRecord(order) {
  const record = node("article", "", "order-record");
  const heading = order.setName ? `Подписка «${order.setName}»` : "Заказ отдельных товаров";
  record.append(
    node("h3", heading),
    node("p", `${order.number} · ${order.setName
      ? (subscriptionActive(order.dates) ? "Активная тестовая подписка" : "Тестовая подписка завершилась")
      : "Тестовый заказ"}`, "form-hint"),
    node("p", cityAddress(order.address)),
  );

  const dates = node("ul", "", "date-list");
  dateList(dates, order.dates);
  const weekday = displayDay.format(new Date(order.dates[0]));
  record.append(node("p", `График доставки: ${weekday}, ${order.slot}`), dates);
  if (order.extras.length) {
    const extras = node("ul", "", "checkout-items");
    for (const item of order.extras) appendItem(extras, `${item.name} × ${item.quantity}`, item.total);
    record.append(extras);
  }
  if (order.comment) record.append(node("p", `Комментарий: ${order.comment}`));
  if (order.call) record.append(node("p", "Отмечен звонок оператора для подтверждения."));
  if (order.reminder) record.append(node("p", "Отмечено напоминание за день до доставки."));

  const prices = node("dl", "", "cart-prices");
  if (order.week) appendPrice(prices, "Набор за неделю", order.week);
  if (order.redeemed) appendPrice(prices, "Списано булочками", -order.redeemed / 100);
  appendPrice(prices, "Сумма тестового заказа", order.paid / 100, true);
  if (order.earned) prices.append(node("div", `Начислено булочек: ${number.format(order.earned / 100)}`));
  record.append(prices);
  return record;
}

export function startCustomerFlow(page, params, shop) {
  const accountLink = id("account-link");
  const authenticated = signedIn();
  const nextIsCheckout = params.get("next") === "checkout";
  let account = readAccount();
  let updateCheckout = () => {};

  if (authenticated) {
    accountLink.textContent = "Кабинет";
    accountLink.setAttribute("aria-label", "Личный кабинет");
  }
  if (page === "account") accountLink.setAttribute("aria-current", "page");

  function showOrders() {
    const hasSubscription = account.orders.some((order) => order.week > 0);
    id("subscriptions-empty").hidden = account.orders.length > 0;
    id("account-orders").replaceChildren(...account.orders.map(buildOrderRecord));
    id("schedule-help").hidden = !hasSubscription;
    id("operator-contact").hidden = !hasSubscription;

    if (operatorMessenger) {
      id("operator-link").href = operatorMessenger;
      id("operator-link").hidden = false;
      id("operator-unavailable").hidden = true;
      id("operator-hint").hidden = true;
    }

    const balance = account.orders.reduce((sum, order) => sum + order.earned - order.redeemed, 0);
    id("bonus-balance").textContent = `Баланс: ${number.format(balance / 100)}`;
  }

  function showAddresses() {
    id("addresses-empty").hidden = account.addresses.length > 0;
    id("account-addresses").replaceChildren(
      ...account.addresses.map((address) => node("li", cityAddress(address))),
    );
  }

  if (page === "account") {
    if (!authenticated) {
      const phoneForm = id("phone-form");
      const codeForm = id("code-form");
      const phone = id("login-phone");
      const code = id("login-code");
      id("auth-panel").hidden = false;
      id("example-code").textContent = demoCode;

      phoneForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (phone.value.replace(/\D/g, "") !== demoPhone.replace(/\D/g, "")) {
          changeMessage(id("phone-error"), `Для проверки введите номер ${demoPhone}.`);
          phone.focus();
          return;
        }
        changeMessage(id("phone-error"));
        phoneForm.hidden = true;
        codeForm.hidden = false;
        code.focus();
      });

      id("edit-phone").addEventListener("click", () => {
        codeForm.reset();
        changeMessage(id("code-error"));
        codeForm.hidden = true;
        phoneForm.hidden = false;
        phone.focus();
      });

      codeForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (code.value.trim() !== demoCode) {
          changeMessage(id("code-error"), "Код не совпал. Введите тестовый код из подсказки.");
          code.focus();
          return;
        }
        try {
          sessionStorage.setItem(sessionKey, "demo");
          location.reload();
        } catch {
          changeMessage(id("code-error"), "Разрешите хранение данных в браузере для тестового входа.");
        }
      });
      return updateCheckout;
    }

    if (nextIsCheckout && account.profile) {
      location.replace("./?page=checkout");
      return updateCheckout;
    }

    const profileForm = id("profile-form");
    const currentProfile = account.profile;
    id("profile-panel").hidden = false;
    id("profile-phone").value = demoPhone;
    id("save-profile").textContent = nextIsCheckout ? "Сохранить и продолжить" : "Сохранить профиль";
    for (const field of ["givenName", "familyName", "middleName"]) {
      profileForm.elements[field].value = currentProfile?.[field] ?? "";
    }
    if (currentProfile) {
      id("account-dashboard").hidden = false;
      showOrders();
      showAddresses();
    }

    profileForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const profile = Object.fromEntries(
        [...new FormData(profileForm)].map(([key, value]) => [key, value.trim()]),
      );
      if (!profile.givenName || !profile.familyName) {
        changeMessage(id("profile-error"), "Введите имя и фамилию.");
        profileForm.elements[!profile.givenName ? "givenName" : "familyName"].focus();
        return;
      }
      account = { ...readAccount(), profile };
      if (storeAccount(account, id("profile-error"))) {
        if (nextIsCheckout) {
          location.replace("./?page=checkout");
        } else {
          id("account-dashboard").hidden = false;
          showOrders();
          showAddresses();
          shop.announce("Профиль сохранён.");
        }
      }
    });

    id("address-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const address = form.elements.address.value.trim();
      if (!address) {
        changeMessage(id("address-error"), "Введите улицу и номер дома.");
        form.elements.address.focus();
        return;
      }
      account = readAccount();
      addAddress(account, address);
      if (storeAccount(account, id("address-error"))) {
        form.reset();
        showAddresses();
        shop.announce("Адрес сохранён.");
      }
    });

    id("sign-out").addEventListener("click", () => {
      sessionStorage.removeItem(sessionKey);
      location.replace("./?page=account");
    });
  }

  if (page === "checkout") {
    if (!shop.summary().total) {
      id("checkout-empty").hidden = false;
      return updateCheckout;
    }

    if (!authenticated || !account.profile) {
      location.replace("./?page=account&next=checkout");
      return updateCheckout;
    }

    const form = id("checkout-form");
    const day = id("delivery-day");
    const slot = id("delivery-slot");
    const savedAddress = id("saved-address");
    const address = id("checkout-address");
    const redeem = id("redeem-bonuses");
    const submit = document.querySelector(".checkout-submit");
    const error = id("checkout-error");
    let orderSubmitted = false;

    if (account.addresses.length) {
      id("saved-address-field").hidden = false;
      const options = account.addresses.map((item, index) => new Option(cityAddress(item), String(index)));
      savedAddress.append(...options, new Option("Другой адрес", "new"));
    } else {
      savedAddress.append(new Option("Другой адрес", "new"));
    }

    function updateAddressMode() {
      const isNew = savedAddress.value === "new";
      id("new-address-fields").hidden = !isNew;
      address.disabled = !isNew;
      form.elements.saveAddress.disabled = !isNew;
    }

    function showDates() {
      const quote = shop.summary();
      const count = quote.week ? deliveryCount : 1;
      const dates = deliveryDates(day.value, count);
      dateList(id("delivery-dates"), dates);
    }

    function renderSummary() {
      account = readAccount();
      const quote = shop.summary();
      id("checkout-empty").hidden = quote.total > 0;
      id("checkout-content").hidden = quote.total === 0;
      if (!quote.total) return;
      const amounts = orderAmounts(quote, account.orders, redeem.checked);
      id("delivery-caption").textContent = quote.week
        ? "Один выбранный интервал на все четыре доставки. Время новосибирское. Интервалы для примера."
        : "Разовая доставка. Время новосибирское. Интервалы для примера.";
      const items = id("checkout-items");
      items.replaceChildren();
      if (quote.set) appendItem(items, `«${quote.set.name}» × 4 доставки`, quote.subscription);
      for (const item of quote.extras) appendItem(items, `${item.name} × ${item.quantity}`, item.total);

      const prices = id("checkout-prices");
      prices.replaceChildren();
      if (quote.week) appendPrice(prices, "Набор за неделю", quote.week);
      if (quote.subscription) appendPrice(prices, "Подписка · 4 доставки", quote.subscription);
      if (quote.extrasTotal) appendPrice(prices, "Отдельные товары · разово", quote.extrasTotal);
      if (amounts.redeemed) appendPrice(prices, "Списать булочки", -amounts.redeemed / 100);
      appendPrice(prices, "Итого", amounts.paid / 100, true);
      id("checkout-payable").textContent = rubles(amounts.paid / 100);

      id("redeem-field").hidden = !amounts.available;
      id("redeem-label").textContent = `Списать булочки на ${rubles(amounts.available / 100)}`;
      if (!amounts.available) redeem.checked = false;
      id("bonus-preview").textContent = amounts.earned
        ? `За подписку начислим булочки: ${number.format(amounts.earned / 100)}.` : "";
      showDates();
    }

    savedAddress.addEventListener("change", updateAddressMode);
    id("edit-checkout-cart").addEventListener("click", (event) => shop.openCart(event.currentTarget));
    day.addEventListener("change", () => {
      const intervals = deliverySlots[day.value] ?? [];
      slot.replaceChildren(
        new Option(intervals.length ? "Выберите интервал" : "Сначала выберите день", ""),
        ...intervals.map((time) => new Option(time, time)),
      );
      slot.disabled = !intervals.length;
      showDates();
    });
    redeem.addEventListener("change", renderSummary);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (orderSubmitted) return;
      const quote = shop.summary();
      if (!quote.total) return;
      const selectedAddress = savedAddress.value === "new"
        ? address.value.trim() : account.addresses[Number(savedAddress.value)];
      const dates = deliveryDates(day.value, quote.week ? deliveryCount : 1);
      if (!selectedAddress) {
        changeMessage(error, "Укажите адрес доставки.");
        address.focus();
        return;
      }
      if (!dates.length || !deliverySlots[day.value]?.includes(slot.value)) {
        changeMessage(error, "Выберите день и интервал доставки.");
        (!dates.length ? day : slot).focus();
        return;
      }

      account = readAccount();
      let order = account.orders.find((item) => item.key === quote.revision);
      if (!order) {
        const amounts = orderAmounts(quote, account.orders, redeem.checked);
        order = {
          key: quote.revision,
          number: `BB-${String(account.orders.length + 1).padStart(3, "0")}`,
          setName: quote.set?.name ?? "",
          week: quote.week,
          extras: quote.extras,
          address: selectedAddress,
          slot: slot.value,
          dates,
          comment: form.elements.comment.value.trim(),
          call: form.elements.call.checked,
          reminder: form.elements.reminder.checked,
          paid: amounts.paid,
          earned: amounts.earned,
          redeemed: amounts.redeemed,
        };
        account.orders.unshift(order);
        if (savedAddress.value === "new" && form.elements.saveAddress.checked) addAddress(account, selectedAddress);
        if (!storeAccount(account, error)) return;
      }
      orderSubmitted = true;
      submit.disabled = true;
      shop.clear(quote.revision);
      location.replace(`./?page=receipt&order=${encodeURIComponent(order.key)}`);
    });

    updateAddressMode();
    renderSummary();
    id("checkout-content").hidden = false;
    updateCheckout = renderSummary;
  }

  if (page === "receipt") {
    const order = authenticated && account.orders.find((item) => item.key === params.get("order"));
    if (order) {
      id("receipt-message").textContent = `Заказ ${order.number} сохранён в этом браузере.`;
      id("receipt-details").append(buildOrderRecord(order));
    } else {
      location.replace("./?page=account");
    }
  }

  return updateCheckout;
}

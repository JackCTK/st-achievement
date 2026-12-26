import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { App, Component } from "vue";
import type { AppKey } from "../api/client";
import en from "../i18n/en.json";
import th from "../i18n/th.json";

/**
 * Mounts the real HomeView and DestinationCard on the real ctk-card and ctk-button classes, with
 * Vue's own prop handling, so a name or value the component ignores fails here.
 * Bun has no DOM: only the parts needed before the components draw themselves are faked.
 */
class FakeElement extends EventTarget {
  parentNode: FakeElement | null = null;
  children: FakeElement[] = [];
  style = { setProperty() {}, cssText: "" };
  attrs = new Map<string, string>();
  constructor(public tagName = "") {
    super();
  }
  getAttribute(name: string) {
    return this.attrs.get(name.toLowerCase()) ?? null;
  }
  setAttribute(name: string, value: unknown) {
    this.change(name.toLowerCase(), String(value));
  }
  removeAttribute(name: string) {
    this.change(name.toLowerCase(), null);
  }
  /** Like a browser: names are lower case, and the component hears only the ones it observes. */
  change(name: string, value: string | null) {
    const old = this.getAttribute(name);
    if (value === null) this.attrs.delete(name);
    else this.attrs.set(name, value);
    if ((this.constructor as any).observedAttributes?.includes(name)) {
      (this as any).attributeChangedCallback(name, old, value);
    }
  }
}

type Card = FakeElement & { cardTitle: string; href?: string };
type Button = FakeElement & { label: string; disabled: boolean; noArrow: boolean };

const TITLES = [
  "gamesTitle",
  "ebooksTitle",
  "watchTitle",
  "suppliesTitle",
  "gunplaTitle",
  "parcelsTitle",
  "pdfTitle",
  "billTitle",
] as const;
const APPS: AppKey[] = ["games", "ebooks", "watchlist", "supplies", "gunpla", "parcels", "pdf-split"];
const BILL = 7;

const elements = new Map<string, new () => FakeElement>();
const stored = new Map<string, string>();
const fakes = {
  MouseEvent: class extends Event {
    button = 0;
  },
  HTMLElement: FakeElement,
  customElements: {
    get: (tag: string) => elements.get(tag),
    define: (tag: string, type: new () => FakeElement) => elements.set(tag, type),
  },
  document: {
    createComment: () => ({}),
    createTreeWalker: () => ({}),
    createElement: () => new FakeElement(),
    documentElement: {},
  },
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  },
  fetch: (url: string, init?: RequestInit) => answer(String(url), init),
};
const real = Object.keys(fakes).map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);

let vue: typeof import("vue");
let HomeView: Component;
let app: App<FakeElement> | undefined;
/** The fake API. Nothing in this file reaches a network. */
let answer: (url: string, init?: RequestInit) => Promise<Response>;

/** Compiles the two components under test; any other .vue file only draws its slot. */
async function compileVue(path: string): Promise<string> {
  if (!/\/(HomeView|DestinationCard)\.vue$/.test(path)) {
    return "export default (_, { slots }) => slots.default?.();";
  }
  const { compileScript, parse } = await import("vue/compiler-sfc");
  const compilerOptions = { isCustomElement: (tag: string) => tag.startsWith("ctk-") };
  const { descriptor } = parse(await Bun.file(path).text(), {
    filename: path,
    templateParseOptions: compilerOptions,
  });
  return compileScript(descriptor, {
    id: "test",
    inlineTemplate: true,
    templateOptions: { compilerOptions },
  }).content;
}

beforeAll(async () => {
  for (const [name, value] of Object.entries(fakes)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  Bun.plugin({
    name: "vue-files",
    setup(build) {
      build.onLoad({ filter: /\.vue$/ }, async ({ path }) => ({
        contents: await compileVue(path),
        loader: "ts",
      }));
      // Not under test, and these need Vite or a real page.
      build.onLoad({ filter: /\/(landing\/index|design-system\/toast|useLenis)\.ts$/ }, () => ({
        contents: `export const landingImage = (src) => ({ src });
          export const useToast = () => ({ add() {} });
          export const useLenis = () => {};`,
        loader: "ts",
      }));
      // Made by a Vite plugin in the real build; the fake API answers in JSON.
      build.module("virtual:proto-descriptor", () => ({ exports: { default: {} }, loader: "object" }));
    },
  });
  await import("@ctk-apps/ui");
  vue = await import("vue");
  HomeView = (await import("./HomeView.vue")).default;
});

afterEach(async () => {
  app?.unmount();
  app = undefined;
  const { useAuth } = await import("../composables/useAuth");
  const { createPinia, setActivePinia } = await import("pinia");
  setActivePinia(createPinia());
  useAuth().logout();
});

afterAll(() => {
  for (const [name, descriptor] of real) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const click = (el: FakeElement) => el.dispatchEvent(new MouseEvent("click", { cancelable: true }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

async function mountHome(apps: AppKey[], pendingApps: AppKey[] = [], locale: "en" | "th" = "en") {
  const sent: string[] = [];
  let finishRequest = () => {};
  answer = async (url, init) => {
    if (url.endsWith("/auth/me")) {
      return Response.json({ id: 1, username: "someone", role: "user", config: { locale }, apps, pendingApps });
    }
    if (!url.endsWith("/access/requests")) throw new Error(`Unexpected call: ${url}`);
    sent.push(JSON.parse(String(init?.body)).app);
    await new Promise<void>((resolve) => (finishRequest = resolve));
    return Response.json({ error: "Try later" }, { status: 503 });
  };
  stored.set("steam_tracker_token", "test");
  stored.set("st-achievement.locale", locale);

  const { i18n } = await import("../i18n");
  const { routerKey } = await import("vue-router");
  const visited: string[] = [];
  const router = {
    resolve: (to: { name: string }) => ({ href: `/${to.name}` }),
    push: async (to: { name: string }) => void visited.push(to.name),
    replace: async (to: { name: string }) => void visited.push(to.name),
  };
  const leave = (el: FakeElement) => {
    if (el.parentNode) el.parentNode.children = el.parentNode.children.filter((child) => child !== el);
    el.parentNode = null;
  };
  const renderer = vue.createRenderer<FakeElement, FakeElement>({
    patchProp: vue.patchProp as never,
    createElement: (tag) => {
      const Type = elements.get(tag);
      return Type ? new Type() : new FakeElement(tag);
    },
    createText: () => new FakeElement("#text"),
    createComment: () => new FakeElement("#comment"),
    setText() {},
    setElementText() {},
    parentNode: (el) => el.parentNode,
    nextSibling: (el) => el.parentNode?.children[el.parentNode.children.indexOf(el) + 1] ?? null,
    insert(el, parent, anchor) {
      leave(el);
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, el);
      el.parentNode = parent;
    },
    remove: leave,
  });
  const root = new FakeElement("root");
  app = renderer.createApp(HomeView).use(i18n).provide(routerKey, router as never);
  app.mount(root);
  await settle();

  const inside = (el: FakeElement): FakeElement[] => [el, ...el.children.flatMap(inside)];
  const all = inside(root);
  return {
    cards: all.filter((el) => el instanceof elements.get("ctk-card")!) as Card[],
    buttons: all.filter((el) => el instanceof elements.get("ctk-button")!) as Button[],
    images: all.filter((el) => el.tagName === "img"),
    visited,
    sent,
    finishRequest: async () => {
      finishRequest();
      await settle();
    },
  };
}

describe("home cards", () => {
  test.each([
    ["en", en],
    ["th", th],
  ] as const)("all 8 cards show the app name (%s)", async (locale, messages) => {
    const { cards, images } = await mountHome(["games"], ["ebooks"], locale);
    expect(cards.map((card) => card.cardTitle)).toEqual(TITLES.map((key) => messages.home[key]));
    // The name is text now, so the picture must not repeat it to a screen reader.
    expect(images.map((image) => image.getAttribute("alt"))).toEqual(Array(8).fill(""));
  });

  test("only cards that open have an arrow", async () => {
    const { buttons } = await mountHome(["games", "supplies"], ["ebooks"]);
    expect(buttons.map((button) => !button.noArrow)).toEqual([
      true, // games
      false, // ebooks: waiting for approval
      false,
      true, // supplies
      false,
      false,
      false,
      true, // bill split is open to everyone
    ]);
  });

  test("only a card waiting for approval has its button off", async () => {
    const { buttons } = await mountHome(["games"], ["ebooks"]);
    expect(buttons.flatMap((button, i) => (button.disabled ? [i] : []))).toEqual([1]);
  });

  test("the bill split button opens bill split", async () => {
    const { buttons, visited } = await mountHome([]);
    expect(buttons[BILL]!.disabled).toBe(false);
    click(buttons[BILL]!);
    expect(visited).toEqual(["discount"]);
  });

  test("sending a request turns off that card's button only", async () => {
    const { buttons, sent, finishRequest } = await mountHome([]);
    click(buttons[2]!);
    await vue.nextTick();
    expect(sent).toEqual(["watchlist"]);
    expect(buttons.flatMap((button, i) => (button.disabled ? [i] : []))).toEqual([2]);
    await finishRequest();
    expect(buttons.some((button) => button.disabled)).toBe(false);
  });
});

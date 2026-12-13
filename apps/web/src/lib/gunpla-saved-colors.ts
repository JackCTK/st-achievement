import { computed, ref } from "vue";
import { api, type GunplaSavedColor } from "../api/client";

/** Shared across the picker and the color list page, so both see the same saved colors. */
const colors = ref<GunplaSavedColor[]>([]);
/** Runners using each preset color id, for ordering the picker. */
const presetUsage = ref<Record<string, number>>({});
const loaded = ref(false);
let inflight: Promise<void> | null = null;

function byName(list: GunplaSavedColor[]): GunplaSavedColor[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

export function useSavedColors() {
  async function load(force = false): Promise<void> {
    if (loaded.value && !force) return;
    if (!inflight) {
      inflight = api
        .listGunplaSavedColors()
        .then((res) => {
          colors.value = res.colors;
          presetUsage.value = Object.fromEntries(
            (res.presetUsage ?? []).map((item) => [item.id, item.count]),
          );
          loaded.value = true;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  }

  async function create(name: string, hex: string): Promise<GunplaSavedColor> {
    const { color } = await api.createGunplaSavedColor({ name, hex });
    colors.value = [...colors.value, color];
    return color;
  }

  async function update(
    id: number,
    patch: { name?: string; hex?: string },
  ): Promise<GunplaSavedColor> {
    const { color } = await api.updateGunplaSavedColor(id, patch);
    colors.value = colors.value.map((item) => (item.id === id ? color : item));
    return color;
  }

  async function remove(id: number): Promise<void> {
    await api.deleteGunplaSavedColor(id);
    colors.value = colors.value.filter((item) => item.id !== id);
  }

  return {
    colors: computed(() => byName(colors.value)),
    presetUsage: computed(() => presetUsage.value),
    loaded: computed(() => loaded.value),
    load,
    create,
    update,
    remove,
  };
}

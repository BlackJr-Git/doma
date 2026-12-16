import { describe, expect, it } from "vitest";

import { addDays, computePeremption, isBientotPerime } from "../src/db/rules/peremption";

describe("règle péremption estimée", () => {
  const durees = { frigoJ: 5, congelateurJ: 270, placardJ: 365, ouvertJ: 3 };

  it("utilise la durée de vie de la zone à l'entrée", () => {
    expect(computePeremption({ zone: "frigo", dateEntree: "2026-12-10T10:00:00Z", durees })).toBe(
      "2026-12-15T10:00:00Z",
    );
    expect(computePeremption({ zone: "placard", dateEntree: "2026-12-10T10:00:00Z", durees })).toBe(
      "2027-12-10T10:00:00Z",
    );
  });

  it("ramène la date à l'ouverture + durée après ouverture si c'est plus court", () => {
    expect(
      computePeremption({
        zone: "frigo",
        dateEntree: "2026-12-10T10:00:00Z",
        dateOuverture: "2026-12-10T20:00:00Z",
        durees,
      }),
    ).toBe("2026-12-13T20:00:00Z");

    // Si la date d'entrée reste la plus proche, c'est elle qui gagne.
    expect(
      computePeremption({
        zone: "frigo",
        dateEntree: "2026-12-10T10:00:00Z",
        dateOuverture: "2026-12-13T10:00:00Z",
        durees,
      }),
    ).toBe("2026-12-15T10:00:00Z");
  });

  it("renvoie null si aucune durée n'est connue", () => {
    expect(computePeremption({ zone: "placard", dateEntree: "2026-12-10T10:00:00Z", durees: {} })).toBeNull();
  });

  it("détecte les produits qui périment sous 2 jours", () => {
    const maintenant = new Date("2026-12-10T10:00:00Z");
    expect(isBientotPerime("2026-12-12T09:00:00Z", maintenant)).toBe(true);
    expect(isBientotPerime("2026-12-12T11:00:00Z", maintenant)).toBe(false);
    expect(isBientotPerime(null, maintenant)).toBe(false);
  });

  it("addDays gère les changements de mois", () => {
    expect(addDays("2026-12-30T00:00:00Z", 3)).toBe("2027-01-02T00:00:00Z");
  });
});

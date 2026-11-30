// The Court page's reference panels: leaders and traits, treaties, owned,
// localized and craftable assets.
import { byId, escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { formatDelta, modifierIsMandatory, modifierTargetText, parseLocalizedAsset, parseModifierAmount } from "./dice.js";

const empty = (text) => `<p class="empty-state">${text}</p>`;
const pill = (html) => `<span class="meta-pill">${html}</span>`;

export function renderFamilyAssets(ctx) {
  const host = byId("family-assets");
  const assets = [...ctx.familyAssets, ...ctx.treatyAssets];
  byId("owned-asset-count").textContent = String(assets.length);
  if (!assets.length) {
    host.innerHTML = empty("Nessun asset unico registrato per La Mano.");
    return;
  }
  host.innerHTML = assets
    .map((asset) => {
      const modifiers = asset.modifiers || [];
      const notes = modifiers.map((m) =>
        pill(`${modifierIsMandatory(m) ? "Automatico" : "Situazionale"} · ${linkify(formatDelta(parseModifierAmount(m.amount)))}`),
      );
      if (!modifiers.length) notes.push(pill("Nessun modificatore dadi strutturato"));
      if (asset.treatyName) notes.push(pill(`Concesso dal trattato: ${linkify(asset.treatyName)} · con ${linkify(asset.partner)}`));
      return `
      <article class="asset-card">
        <div class="asset-card-header">
          <span class="asset-name">${linkify(asset.name || "Asset senza nome")}</span>
          <span class="asset-type">${linkify(asset.type || "Asset")}</span>
        </div>
        <p class="asset-description">${linkify(asset.description || "Descrizione non disponibile.")}</p>
        ${asset.effect ? `<p class="asset-effect">${linkify(asset.effect)}</p>` : ""}
        <div class="asset-meta">${asset.generationTime ? pill(`Tempo: ${linkify(asset.generationTime)}`) : ""}${notes.join("")}</div>
      </article>`;
    })
    .join("");
}

function traitCard(ctx, traitId) {
  const trait = ctx.traitsById[traitId];
  if (!trait) return `<div class="trait-card"><strong>${linkify(traitId)}</strong><p>Tratto non trovato in traits.json.</p></div>`;
  const modifiers = (trait.modifiers || [])
    .map((m) => {
      const isArmyRule = Boolean(m.armies);
      const value =
        m.amount === undefined ? "" : isArmyRule ? ` · Valore: ${m.amount}` : ` · ${formatDelta(parseModifierAmount(m.amount))}`;
      const scopeNote = isArmyRule ? " (non incluso nella riserva della Compagnia)" : "";
      return `<li><strong>${linkify(modifierTargetText(m))}${linkify(value)}</strong> <span class="trait-modifier-kind">${modifierIsMandatory(m) ? "Automatico" : "Situazionale"}</span>${linkify(scopeNote)}<br>${linkify(m.situation || "Nessuna condizione specificata.")}</li>`;
    })
    .join("");
  return `
        <div class="trait-card">
          <div class="trait-card-heading"><strong>${linkify(trait.label || traitId)}</strong><span class="trait-id">${linkify(traitId)}</span></div>
          <p>${linkify(trait.description || "")}</p>
          ${modifiers ? `<ul class="trait-modifier-list">${modifiers}</ul>` : '<p class="trait-no-modifiers">Nessun modificatore definito.</p>'}
        </div>`;
}

export function renderCourt(ctx) {
  const host = byId("court-members");
  byId("court-member-count").textContent = String(ctx.leaders.length);
  if (!ctx.leaders.length) {
    host.innerHTML = empty("Nessun leader registrato per La Mano in families.json.");
    return;
  }
  host.innerHTML = ctx.leaders
    .map((leader) => {
      const portrait = leader.portrait
        ? `<img class="court-portrait" src="${escapeHtml(leader.portrait)}" alt="" loading="lazy" onerror="this.hidden=true">`
        : "";
      return `
      <article class="court-member">
        ${portrait}
        <div class="court-member-main">
          <div class="court-member-heading"><strong>${linkify(leader.name || "Leader senza nome")}</strong><span>${linkify(leader.role || "Ruolo non specificato")}</span></div>
          <div class="trait-list">${leader.traits.map((id) => traitCard(ctx, id)).join("")}</div>
        </div>
      </article>`;
    })
    .join("");
}

export function renderTreaties(ctx) {
  const host = byId("family-treaties");
  byId("treaty-count").textContent = String(ctx.treaties.length);
  host.innerHTML = ctx.treaties.length
    ? ctx.treaties
        .map((row) => {
          const count = ctx.model.treatyModifiers(row).length;
          const text = count
            ? `${count} modificatore/i definito/i per questo lato del trattato.`
            : "Nessun bonus o malus diretto alla riserva di dadi.";
          const def = row.definition || {};
          return `
        <article class="asset-card treaty-card">
          <div class="asset-card-header"><span class="asset-name">${linkify(row.type)}</span><span class="asset-type">Con ${linkify(row.partner)}</span></div>
          <p class="asset-description">${linkify(def.description || "")}</p>
          ${def.effects ? `<p class="asset-effect">${linkify(def.effects)}</p>` : ""}
          <div class="asset-meta">${pill(linkify(text))}</div>
        </article>`;
        })
        .join("")
    : empty("Nessun trattato attivo registrato per La Mano.");

  byId("unilateral-treaties").innerHTML = ctx.oneSidedAgainst
    .map(
      (t) => `
      <article class="asset-card treaty-one-sided">
        <div class="asset-card-header"><span class="asset-name">${linkify(t.type)}</span><span class="asset-type">Unilaterale</span></div>
        <p class="asset-description">Dichiarato da ${linkify(t.from)} verso La Mano, ma <strong>bidirectional: false</strong>. La Mano non è parte del patto e non riceve i suoi modificatori.</p>
      </article>`,
    )
    .join("");
}

export function renderLocalizedAssets(ctx) {
  const host = byId("localized-assets");
  byId("localized-asset-count").textContent = String(ctx.localizedAssets.length);
  if (!ctx.localizedAssets.length) {
    host.innerHTML = empty("Nessun asset localizzato registrato.");
    return;
  }
  host.innerHTML = ctx.localizedAssets
    .map((asset) => {
      const parsed = parseLocalizedAsset(asset);
      const bonus = parsed.conflict
        ? pill("Dato da verificare")
        : pill(`Bonus contestuale: ${linkify(formatDelta({ normal: parsed.amount, expert: 0, master: 0 }))}`);
      return `
      <article class="asset-card">
        <div class="asset-card-header"><span class="asset-name">${linkify(asset.name || "Asset localizzato")}</span><span class="asset-type">${linkify(asset.place.name)}</span></div>
        <p class="asset-description">${linkify(asset.description || "")}</p>
        ${asset.effect ? `<p class="asset-effect">${linkify(asset.effect)}</p>` : ""}
        <div class="asset-meta">${pill(`Controllo del luogo: ${linkify(asset.place.owner || "non specificato")}`)}${bonus}</div>
        ${parsed.conflict ? '<p class="modifier-conflict">Descrizione ed effect riportano bonus differenti: il calcolatore non applica automaticamente questo bonus.</p>' : ""}
      </article>`;
    })
    .join("");
}

export function renderCraftableAssets(ctx) {
  const host = byId("craftable-assets");
  const resourceName = (id) => ctx.model.resourcesById[id]?.name || id;
  byId("craftable-asset-count").textContent = String(ctx.craftable.length);
  const resources = [...ctx.resourceIds].map(resourceName).sort((a, b) => a.localeCompare(b, "it"));
  byId("controlled-resources").textContent = resources.length
    ? `Risorse controllate (${resources.length}): ${resources.join(", ")}.`
    : "La Mano non risulta controllare risorse utilizzabili per il crafting.";
  if (!ctx.craftable.length) {
    host.innerHTML = empty("Nessun asset craftabile soddisfa tutti i requisiti con le risorse attualmente controllate da La Mano.");
    return;
  }
  host.innerHTML = ctx.craftable
    .map((asset) => {
      const required = asset.requirementIds || [];
      const requirements = required.length
        ? required.map((id) => `<span class="requirement-pill">${linkify(resourceName(id))}</span>`).join("")
        : '<span class="requirement-pill">Nessuna risorsa richiesta</span>';
      return `
      <article class="asset-card">
        <div class="asset-card-header"><span class="asset-name">${linkify(asset.name || "Asset senza nome")}</span><span class="asset-type">${linkify(asset.type || "Craftabile")}</span></div>
        <p class="asset-description">${linkify(asset.description || "Descrizione non disponibile.")}</p>
        <div class="requirement-list">${requirements}</div>
        ${asset.generationTime ? `<div class="asset-meta">${pill(`Tempo di creazione: ${linkify(asset.generationTime)}`)}</div>` : ""}
        <p class="input-note">Disponibile alla creazione, ma non conteggiato nei tiri finché non compare tra gli asset della famiglia in families.json.</p>
      </article>`;
    })
    .join("");
}

// Live Concierge shared logic — client-safe (no Node APIs).
//
// Pure functions copied verbatim from server.ts (the custom-server relay
// that Firebase App Hosting never runs in production). The browser now talks
// to the Gemini Live API directly with an ephemeral token, so the same
// catalog search / routing / tool logic runs client-side in
// gemini-live-concierge.tsx. server.ts keeps its own copies for local/AI
// Studio preview; keep the two in sync if the assistant's knowledge changes.
//
// No API key or secret lives in this file.
import { Type, type FunctionDeclaration } from '@google/genai';

export interface CatalogVariant {
  id: string;
  size: string;
  thickness: string;
  price: number;
}

export interface CatalogMarble {
  id: string;
  name: string;
  materialType: string;
  category?: string;
  origin?: string;
  uses?: string;
  characteristics?: string;
  description?: string;
  imageUrl?: string;
  stockStatus?: string;
  onSale?: boolean;
  discount?: number;
  isHidden?: boolean;
  variants?: CatalogVariant[];
}

export interface CatalogFixing {
  id: string;
  name: string;
  category: string;
  price: number;
  unit?: string;
  description?: string;
  stockStatus?: string;
  isHidden?: boolean;
  onSale?: boolean;
  discount?: number;
  imageUrl?: string;
}

export interface CatalogServiceProvider {
  id: string;
  name: string;
  service: string;
  phone: string;
  status?: string;
  rating?: number;
  jobs?: Array<{ id?: string; title: string; price: number; unit: string }>;
}

export interface CatalogRepresentative {
  id: string;
  nameEn: string;
  nameUr?: string;
  phone: string;
  whatsapp?: string;
  regionEn: string;
  regionUr?: string;
  cities?: string[];
  designationEn?: string;
  officeAddressEn?: string;
  isActive?: boolean;
}

export interface CatalogPartnerCompany {
  id: string;
  nameEn: string;
  nameUr?: string;
  descriptionEn?: string;
  isWorkingWith?: boolean;
  websiteUrl?: string;
}

export interface QuotationItemSummary {
  name: string;
  type: string;
  total: number;
}

export interface FullAppSnapshot {
  marbles: CatalogMarble[];
  fixingMaterials: CatalogFixing[];
  serviceProviders: CatalogServiceProvider[];
  representatives: CatalogRepresentative[];
  partnerCompanies: CatalogPartnerCompany[];
  costsConfig: Record<string, any>;
  businessConfig: Record<string, any>;
  buildYourHome?: Record<string, any>;
  renovation?: Record<string, any>;
  quotationItems: QuotationItemSummary[];
  quotationTotalPKR: number;
  activeProduct?: { id: string; name?: string } | null;
}

export function toSeoThumbUrl(rawUrl: string | undefined, name: string, id: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return `https://placehold.co/600x400?text=${encodeURIComponent(`Stone Expert - ${name}`)}`;
  }
  if (trimmed.startsWith('data:') || trimmed.includes('/api/stone-image/stone-expert-')) {
    return trimmed;
  }
  const slug =
    (name || 'marble')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'marble';
  const params = new URLSearchParams({ id });
  if (trimmed.startsWith('http') || trimmed.startsWith('/images/')) {
    params.set('src', trimmed);
  }
  return `/api/stone-image/stone-expert-${slug}.jpg?${params.toString()}`;
}

// Products whose price is a FIXED per-piece price, never a per-sqft rate.
// (Same list the order page already uses in src/app/order/[marbleId]/page.tsx.)
export const PER_PIECE_MATERIAL_TYPES = ['Vanity', 'Inlay', 'Antique'];

export function isPerPieceProduct(m: {
  materialType?: string | null;
  category?: string | null;
}): boolean {
  const t = (m?.materialType || '').trim();
  const c = (m?.category || '').trim();
  return PER_PIECE_MATERIAL_TYPES.includes(t) || PER_PIECE_MATERIAL_TYPES.includes(c);
}

// "Counters (24\" x 96\") (6-Sutar)" — the size + type that must travel with every rate.
export function variantLabel(v: {
  size?: string | null;
  thickness?: string | null;
} | null | undefined): string {
  if (!v) return 'Standard';
  const size = (v.size || '').trim();
  const thick = (v.thickness || '').trim();
  if (size && thick) return `${size} (${thick})`;
  return size || thick || 'Standard';
}

// One-line price text for one variant, always with its size + type + unit.
export function variantPriceLabel(
  v: { size?: string | null; thickness?: string | null; price?: number | null } | null | undefined,
  perPiece: boolean
): string {
  const price = Number(v?.price) || 0;
  if (price <= 0) return `${variantLabel(v)} — price not listed`;
  return perPiece
    ? `Rs. ${price} per piece (fixed) — ${variantLabel(v)}`
    : `Rs. ${price}/sqft — ${variantLabel(v)}`;
}

export function buildFullAppSummary(snapshot: FullAppSnapshot): string {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const visibleFixings = (snapshot.fixingMaterials || []).filter((f) => !f.isHidden);
  const activeProviders = (snapshot.serviceProviders || []).filter(
    (p) => !p.status || p.status === 'active'
  );
  const activeReps = (snapshot.representatives || []).filter((r) => r.isActive !== false);
  const activePartners = (snapshot.partnerCompanies || []).filter((p) => p.isWorkingWith !== false);

  const byCategory: Record<string, string[]> = {};
  for (const m of visibleMarbles) {
    const catKey = m.category || m.materialType || 'Marble';
    if (!byCategory[catKey]) byCategory[catKey] = [];
    const prices = (m.variants || []).map((v) => Number(v.price) || 0).filter((p) => p > 0);
    const minP = prices.length ? Math.min(...prices) : 0;
    const maxP = prices.length ? Math.max(...prices) : 0;
    // A rate is never quoted bare: per-piece items are fixed per piece (never
    // per sqft), per-sqft items carry their size/type variant labels.
    const perPiece = isPerPieceProduct(m);
    const priceLabel =
      minP <= 0
        ? 'price not listed'
        : perPiece
          ? `Rs.${minP}${minP === maxP ? '' : `-${maxP}`} per piece (FIXED, never per sqft)`
          : `Rs.${minP}${minP === maxP ? '' : `-${maxP}`}/sqft`;
    const variantLabels = [
      ...new Set(
        (m.variants || [])
          .map((v) => variantLabel(v))
          .filter((l) => l && l !== 'Standard')
      ),
    ].join(', ');
    const saleTag = m.onSale ? ` [SALE ${m.discount || 0}%]` : '';
    const stockTag =
      m.stockStatus && m.stockStatus !== 'in_stock' ? ` [${m.stockStatus}]` : '';
    byCategory[catKey].push(
      `${m.name}(id:${m.id},${m.origin || 'Local'},${priceLabel}${variantLabels ? ` [${variantLabels}]` : ''}${saleTag}${stockTag})`
    );
  }

  const categoryLines = Object.entries(byCategory)
    .map(([cat, list]) => `- ${cat} (${list.length}): ${list.join(', ')}`)
    .join('\n');

  const fixingsLine = visibleFixings
    .map(
      (f) =>
        `${f.name}(id:${f.id},${f.category},Rs.${f.price}/${f.unit || 'unit'}${f.onSale ? ' SALE' : ''})`
    )
    .join(', ');

  const providersLine = activeProviders
    .map((p) => {
      const jobsStr = (p.jobs || [])
        .map((j) => `${j.title}:Rs.${j.price}/${j.unit}`)
        .join('; ');
      return `${p.name} [${p.service}, Ph:${p.phone}${jobsStr ? `, Rates: ${jobsStr}` : ''}]`;
    })
    .join(' | ');

  const repsLine = activeReps
    .map(
      (r) =>
        `${r.nameEn}/${r.nameUr || ''} (${r.regionEn}, Ph:${r.phone}, Cities:${(r.cities || []).join('/')})`
    )
    .join(' | ');

  const partnersLine = activePartners.map((p) => p.nameEn).join(', ');

  const costs = snapshot.costsConfig || {};
  const edge = costs.edgeProfilePrices || {};
  const fr = costs.fixingRates || {};
  const cfg = snapshot.businessConfig || {};
  const branches = Array.isArray(cfg.cardAddresses)
    ? cfg.cardAddresses.map((b: any) => `${b.title}: ${b.address}`).join(' | ')
    : cfg.address || 'Plot # 375-A, Potohar Road, I-9/3, Islamabad';

  return `
COMPLETE LIVE PORTAL INVENTORY & CAPABILITIES (100% VISIBILITY):
- Total Visible Stones (${visibleMarbles.length}):
${categoryLines || 'None'}

- Fixing Chemicals, Adhesives, Tools & Abrasives (${visibleFixings.length}):
${fixingsLine || 'None'}

- Active Service Providers / Fixers / Polishers / Suzuki Transport (${activeProviders.length}):
${providersLine || 'None'}

- Regional Representatives (${activeReps.length}):
${repsLine || 'None'}

- Partner Marble Companies: ${partnersLine || 'Pak Royal Marbles, Topsun Stone, National Granite'}

- Fabrication, Cutting, Wastage & Delivery Rules:
  Sink Cut: Rs.${costs.sinkCutCost || 3000}, Stove Cut: Rs.${costs.stoveCutCost || 3000}, Inner Cut: Rs.${costs.innerCutRft || 30}/rft, Wastage: ${costs.wastagePercentage || 15}% (vanity ${costs.vanityWastagePercentage || 20}%), Delivery: Rs.${costs.deliveryCostPerTrip || 6000} per ${costs.sqftPerDeliveryTrip || 200} sqft.
  Edge Profiles (PKR/rft): Tukker Rs.${edge.tukker || 60}, Half-Gola Rs.${edge.halfGola || 90}, Full-Gola Rs.${edge.gola || 120}, Diamond Rs.${edge.diamond || 150}, Litac Simple Rs.${edge.litacSimple || 250}, Litac Groove Rs.${edge.litacGroove || 300}.
  Fixing Labour (client provides marble, PKR/sqft): Simple floor 12x24 4-sutar Rs.${fr.simpleFloor?.min || 60} (rate may change after site visit); Counter/sill/coping/stairs 6-sutar Rs.${fr.counterSillCopingStairs?.min || 150}-${fr.counterSillCopingStairs?.max || 200}; Big gangsaw sheet floor Rs.${fr.gangsawFloor?.min || 250}-${fr.gangsawFloor?.max || 350} (book-match is the expensive end); Mechanical fixing labour Rs.${fr.mechanicalLabour?.min || 200}-${fr.mechanicalLabour?.max || 250}, with ordinary clips Rs.${fr.mechanicalClips?.min || 300}-${fr.mechanicalClips?.max || 350} (better clips/bolts/jelly decided on site); Big gangsaw sheet on wall, labour only Rs.${fr.wallGangsaw?.min || 350}-${fr.wallGangsaw?.max || 500} (frame/backlight extra). With normal market bond (e.g. Extreme) add Rs.${costs.bondPerSqft || 50}/sqft.
  On-Site AutoCAD Service: When Stone Expert supplies marble, our team visits the client's site, makes an AutoCAD drawing on site, shows the client the layout/design and piece sizes, and takes the client's agreement before starting work — a service ordinary fixers do not offer.

- Branches & Contacts:
  CEO: ${cfg.ceoName || 'Fida Hussain'} (${cfg.ceoPhone || '0300-3634052'}), WhatsApp: ${cfg.businessWhatsAppNumber || '923003634052'}
  Offices: ${branches}

- ALL App Pages & Tools (use navigate_to_page or get_app_overview):
  1. Home & Category Grids: / (Local Marble, Imported Marble, Local Granite, Imported Granite, Marble Tiles, Corian, Facade Stone, MDM Material, Artificial Stone, Limestone, Inlay, Antique, Vanity, Sale & Discount)
  2. Full Catalog / Chemicals & Tools / Service Providers: /products, /products?tab=tool_chemical, /products?tab=business
  3. Dedicated Services Page (Fixers, Polishers, Suzuki): /services
  4. Regional Representatives & Site Visit Booking: /representatives
  5. AI Stone Specialist & Visualizer: /expert/[id]
  6. 7 Calculators: Simple Area, Multi-Room Floor, Kitchen Counter, Bathroom Vanity, Staircase (AutoCAD), Window Sill, Fixing & Polish Labor
  7. Material Cost Comparison & 1-Click Swap: /order/[id]/compare
  8. Build Your Home Cost Estimator: /build-your-home
  9. Home Renovation Services: /renovation
  10. Completed Projects Portfolio: /our-work
  11. Live Order Tracking: /track-order
  12. Company Brochure & Printable Rate List: /brochure & /brochure?type=price-list
  13. Contact & Factory Map: /contact
`.trim();
}

export function searchCatalog(snapshot: FullAppSnapshot, query?: string, category?: string) {
  const q = (query || '').trim().toLowerCase();
  const cat = (category || '').trim().toLowerCase();

  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const matchedMarbles = visibleMarbles
    .filter((m) => {
      const mType = (m.materialType || '').toLowerCase();
      const mCat = (m.category || '').toLowerCase();
      const mOrigin = (m.origin || '').toLowerCase();
      const mName = (m.name || '').toLowerCase();
      const mUses = (m.uses || '').toLowerCase();
      const mDesc = (m.description || '').toLowerCase();

      const catMatch =
        !cat ||
        cat === 'all' ||
        mType.includes(cat) ||
        mCat.includes(cat) ||
        (cat === 'local marble' && mType.includes('marble') && mOrigin === 'local') ||
        (cat === 'imported marble' && mType.includes('marble') && mOrigin === 'imported') ||
        (cat === 'local granite' && mType.includes('granite') && mOrigin === 'local') ||
        (cat === 'imported granite' && mType.includes('granite') && mOrigin === 'imported') ||
        (cat === 'sale' && Boolean(m.onSale));

      const queryMatch =
        !q ||
        mName.includes(q) ||
        mType.includes(q) ||
        mCat.includes(q) ||
        mOrigin.includes(q) ||
        mUses.includes(q) ||
        mDesc.includes(q);

      return catMatch && queryMatch;
    })
    .slice(0, 15)
    .map((m) => {
      const prices = (m.variants || []).map((v) => Number(v.price) || 0).filter((p) => p > 0);
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const maxPrice = prices.length ? Math.max(...prices) : 0;
      // Fixed-price products (Vanity / Inlay / Antique) must never be labelled
      // per sqft — their price is per piece. Every price carries its variant's
      // size + type (counter vs slab, and which size) so a rate is never quoted alone.
      const perPiece = isPerPieceProduct(m);
      const firstPriced = (m.variants || []).find((v) => Number(v.price) > 0);
      return {
        id: m.id,
        name: m.name,
        materialType: m.materialType,
        category: m.category || m.materialType,
        origin: m.origin || 'Local',
        uses: m.uses || '',
        imageUrl: toSeoThumbUrl(m.imageUrl, m.name, m.id),
        minPricePKR: minPrice,
        stockStatus: m.stockStatus || 'in_stock',
        onSale: Boolean(m.onSale),
        discountPercent: m.discount || 0,
        isPerPiece: perPiece,
        pricingUnit: perPiece ? 'per_piece' : 'per_sqft',
        priceRangePKR: perPiece
          ? `Rs. ${minPrice}${minPrice === maxPrice ? '' : `-${maxPrice}`} per piece (fixed price, NOT per sqft)`
          : minPrice === maxPrice
            ? `Rs. ${minPrice}/sqft`
            : `Rs. ${minPrice}-${maxPrice}/sqft`,
        priceLabel: firstPriced ? variantPriceLabel(firstPriced, perPiece) : 'price not listed',
        variants: (m.variants || []).slice(0, 6).map((v) => ({
          id: v.id,
          size: v.size,
          thickness: v.thickness,
          pricePerSqFt: v.price,
          pricingUnit: perPiece ? 'per_piece' : 'per_sqft',
          priceLabel: variantPriceLabel(v, perPiece),
        })),
      };
    });

  const isChemicalCategory =
    !cat ||
    cat === 'all' ||
    cat.includes('fix') ||
    cat.includes('chem') ||
    cat.includes('tool') ||
    cat.includes('polish') ||
    cat.includes('adhes') ||
    cat.includes('abras');

  const matchedFixings = (snapshot.fixingMaterials || [])
    .filter((f) => !f.isHidden)
    .filter((f) => {
      const fName = (f.name || '').toLowerCase();
      const fCat = (f.category || '').toLowerCase();
      const fDesc = (f.description || '').toLowerCase();
      if (!isChemicalCategory && !q) return false;
      if (!q) return true;
      return fName.includes(q) || fCat.includes(q) || fDesc.includes(q);
    })
    .slice(0, 12)
    .map((f) => ({
      id: f.id,
      name: f.name,
      category: f.category,
      pricePKR: f.price,
      unit: f.unit || 'unit',
      stockStatus: f.stockStatus || 'in_stock',
      onSale: Boolean(f.onSale),
    }));

  const isServiceCategory =
    cat.includes('serv') ||
    cat.includes('fix') ||
    cat.includes('polish') ||
    cat.includes('labor') ||
    cat.includes('driver') ||
    cat.includes('suzuki') ||
    Boolean(q);

  const matchedProviders = isServiceCategory
    ? (snapshot.serviceProviders || [])
        .filter((p) => !p.status || p.status === 'active')
        .filter((p) => {
          if (!q) return cat.includes('serv') || cat.includes('polish') || cat.includes('suzuki') || cat.includes('labor');
          const jobsText = (p.jobs || []).map((j) => j.title).join(' ').toLowerCase();
          return (
            (p.name || '').toLowerCase().includes(q) ||
            (p.service || '').toLowerCase().includes(q) ||
            jobsText.includes(q) ||
            q.includes('fixer') ||
            q.includes('polish') ||
            q.includes('karigar') ||
            q.includes('suzuki') ||
            q.includes('labor') ||
            q.includes('کاریگر') ||
            q.includes('مزدور')
          );
        })
        .slice(0, 8)
        .map((p) => ({
          id: p.id,
          name: p.name,
          service: p.service,
          phone: p.phone,
          rating: p.rating || 5,
          jobs: (p.jobs || []).map((j) => ({
            title: j.title,
            pricePKR: j.price,
            unit: j.unit,
          })),
        }))
    : [];

  const matchedReps = (snapshot.representatives || [])
    .filter((r) => r.isActive !== false)
    .filter((r) => {
      if (!q && !cat.includes('rep')) return false;
      if (cat.includes('rep')) return true;
      const hay = `${r.nameEn} ${r.nameUr || ''} ${r.regionEn} ${(r.cities || []).join(' ')}`.toLowerCase();
      return (
        hay.includes(q) ||
        q.includes('rep') ||
        q.includes('dha') ||
        q.includes('islamabad') ||
        q.includes('rawalpindi') ||
        q.includes('نمائند') ||
        q.includes('visit')
      );
    })
    .map((r) => ({
      id: r.id,
      nameEn: r.nameEn,
      nameUr: r.nameUr || '',
      phone: r.phone,
      regionEn: r.regionEn,
      cities: r.cities || [],
    }));

  return {
    totalMarblesMatched: matchedMarbles.length,
    marbles: matchedMarbles,
    fixingMaterialsAndChemicals: matchedFixings,
    serviceProviders: matchedProviders,
    representatives: matchedReps,
  };
}

export function getAppOverview(snapshot: FullAppSnapshot, scope: string) {
  const s = (scope || 'all').toLowerCase();
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const visibleFixings = (snapshot.fixingMaterials || []).filter((f) => !f.isHidden);
  const activeProviders = (snapshot.serviceProviders || []).filter(
    (p) => !p.status || p.status === 'active'
  );
  const activeReps = (snapshot.representatives || []).filter((r) => r.isActive !== false);
  const activePartners = (snapshot.partnerCompanies || []).filter((p) => p.isWorkingWith !== false);

  const categoryStats: Record<string, { count: number; minPKR: number; maxPKR: number }> = {};
  for (const m of visibleMarbles) {
    const key = m.category || m.materialType || 'Marble';
    if (!categoryStats[key]) {
      categoryStats[key] = { count: 0, minPKR: Infinity, maxPKR: 0 };
    }
    categoryStats[key].count += 1;
    for (const v of m.variants || []) {
      const p = Number(v.price) || 0;
      if (p > 0) {
        categoryStats[key].minPKR = Math.min(categoryStats[key].minPKR, p);
        categoryStats[key].maxPKR = Math.max(categoryStats[key].maxPKR, p);
      }
    }
  }
  const categories = Object.entries(categoryStats).map(([name, st]) => ({
    category: name,
    count: st.count,
    minPKR: st.minPKR === Infinity ? 0 : st.minPKR,
    maxPKR: st.maxPKR,
  }));

  const payload: Record<string, any> = {
    scope: s,
    totalVisibleStones: visibleMarbles.length,
    onSaleStonesCount: visibleMarbles.filter((m) => m.onSale).length,
    totalFixingChemicalsAndTools: visibleFixings.length,
    activeServiceProvidersCount: activeProviders.length,
    activeRepresentativesCount: activeReps.length,
  };

  if (s === 'all' || s === 'categories') {
    payload.categories = categories;
  }
  if (s === 'all' || s === 'chemicals_tools') {
    payload.fixingMaterialsAndTools = visibleFixings.map((f) => ({
      id: f.id,
      name: f.name,
      category: f.category,
      pricePKR: f.price,
      unit: f.unit,
      stockStatus: f.stockStatus || 'in_stock',
    }));
  }
  if (s === 'all' || s === 'services_fixers') {
    payload.serviceProviders = activeProviders.map((p) => ({
      id: p.id,
      name: p.name,
      service: p.service,
      phone: p.phone,
      jobs: p.jobs || [],
    }));
  }
  if (s === 'all' || s === 'representatives') {
    payload.representatives = activeReps;
  }
  if (s === 'all' || s === 'partners') {
    payload.partnerCompanies = activePartners;
  }
  if (s === 'all' || s === 'pricing_rules') {
    payload.costsConfig = snapshot.costsConfig;
  }
  if (s === 'all' || s === 'build_renovation') {
    payload.buildYourHome = snapshot.buildYourHome || {
      baseCostPerSqFt: 120,
      note: 'Covers Grey Structure, Flooring, Electrical, Plumbing, Interior Painting & Fabrication estimates.',
    };
    payload.renovation = snapshot.renovation || {
      note: 'Includes Flooring Replacement, Kitchen Counter Remodel, Bathroom Vanity Upgrade, Wall Cladding & Chemical Polishing.',
    };
  }
  if (s === 'all' || s === 'branches_contact') {
    payload.businessConfig = snapshot.businessConfig;
  }
  if (s === 'all' || s === 'pages') {
    payload.pages = [
      'Home & Live Categories (/)',
      'Full Product Catalog (/products)',
      'Tools & Fixing Chemicals (/products?tab=tool_chemical)',
      'Service Providers & Fixers (/services and /products?tab=business)',
      'Regional Representatives & Site Visits (/representatives)',
      'AI Stone Expert & Visualizer (/expert/[id])',
      '7 Calculators (/order/[id]?calc=simple|floor|kitchen|vanity|stairs|window-sill|labor_quote)',
      'Material Price Comparison (/order/[id]/compare)',
      'Build Your Home Estimator (/build-your-home)',
      'Home Renovation Services (/renovation)',
      'Our Completed Projects (/our-work)',
      'Order Tracking (/track-order)',
      'Company Brochure & Price List (/brochure)',
      'Contact & Factory Map (/contact)',
    ];
  }

  return payload;
}

export function compareCatalogMaterials(
  snapshot: FullAppSnapshot,
  materialNames: string[],
  areaSqFt?: number
) {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const effectiveArea = areaSqFt && areaSqFt > 0 ? areaSqFt : 100;

  const items: Array<{
    id: string;
    name: string;
    materialType: string;
    origin: string;
    ratePerSqFt: number;
    variantLabel: string;
    estimatedTotalPKR: number;
    uses: string;
    pricingUnit: 'per_sqft' | 'per_piece';
    isPerPiece: boolean;
  }> = [];

  for (const rawQuery of materialNames || []) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) continue;
    const found =
      visibleMarbles.find((m) => m.name.toLowerCase() === q) ||
      visibleMarbles.find((m) => m.name.toLowerCase().includes(q)) ||
      visibleMarbles.find((m) => q.includes(m.name.toLowerCase())) ||
      visibleMarbles.find(
        (m) =>
          (m.materialType || '').toLowerCase().includes(q) ||
          (m.category || '').toLowerCase().includes(q)
      );

    if (found && !items.some((x) => x.id === found.id)) {
      const firstVariant = (found.variants || [])[0];
      const rate = Number(firstVariant?.price) || 0;
      // Fixed-price products are NEVER multiplied by area — the fixed price IS the total.
      const perPiece = isPerPieceProduct(found);
      items.push({
        id: found.id,
        name: found.name,
        materialType: found.materialType,
        origin: found.origin || 'Local',
        ratePerSqFt: rate,
        variantLabel: firstVariant ? `${firstVariant.size} (${firstVariant.thickness})` : 'Standard',
        estimatedTotalPKR: perPiece ? Math.round(rate) : Math.round(rate * effectiveArea),
        uses: found.uses || 'Flooring, Stairs & Counters',
        pricingUnit: perPiece ? 'per_piece' : 'per_sqft',
        isPerPiece: perPiece,
      });
    }
  }

  if (items.length === 1) {
    const alt = visibleMarbles.find((m) => m.id !== items[0].id && (m.variants || []).length > 0);
    if (alt) {
      const v = alt.variants![0];
      const altPerPiece = isPerPieceProduct(alt);
      const altRate = Number(v.price) || 0;
      items.push({
        id: alt.id,
        name: alt.name,
        materialType: alt.materialType,
        origin: alt.origin || 'Local',
        ratePerSqFt: altRate,
        variantLabel: `${v.size} (${v.thickness})`,
        estimatedTotalPKR: altPerPiece ? Math.round(altRate) : Math.round(altRate * effectiveArea),
        uses: alt.uses || 'Flooring, Stairs & Counters',
        pricingUnit: altPerPiece ? 'per_piece' : 'per_sqft',
        isPerPiece: altPerPiece,
      });
    }
  }

  return {
    areaSqFt: effectiveArea,
    items: [...items].sort((a, b) => a.ratePerSqFt - b.ratePerSqFt),
  };
}

export function resolveRoute(
  routeKey: string,
  snapshot: FullAppSnapshot,
  marbleId?: string,
  searchQuery?: string,
  displayMode?: 'full_view' | 'scroll_to_row',
  openLightbox?: boolean,
  area?: string
) {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  let matchedMarble: CatalogMarble | undefined;

  if (marbleId?.trim()) {
    const cleanId = marbleId.trim().toLowerCase();
    matchedMarble = visibleMarbles.find((m) => m.id.toLowerCase() === cleanId);
  }
  if (!matchedMarble && searchQuery?.trim()) {
    const q = searchQuery.trim().toLowerCase();
    matchedMarble =
      visibleMarbles.find((m) => m.name.toLowerCase() === q) ||
      visibleMarbles.find((m) => m.name.toLowerCase().includes(q));
  }

  const resolvedMarbleId =
    matchedMarble?.id || marbleId?.trim() || visibleMarbles[0]?.id || 'ziarat-white';
  const qParam = searchQuery && searchQuery.trim() ? encodeURIComponent(searchQuery.trim()) : '';

  // Chemicals / adhesives / tools have their own detail page too
  // (/product-detail/[id] renders fixing materials). If the requested id or
  // name matches a fixing material, open THAT item directly — with its name
  // and price on screen — instead of falling through to a marble.
  const visibleFixings = (snapshot.fixingMaterials || []).filter((f) => !f.isHidden);
  let matchedFixing: CatalogFixing | undefined;
  if (marbleId?.trim()) {
    const cleanId = marbleId.trim().toLowerCase();
    matchedFixing = visibleFixings.find((f) => f.id.toLowerCase() === cleanId);
  }
  if (!matchedFixing && searchQuery?.trim()) {
    const q = searchQuery.trim().toLowerCase();
    matchedFixing =
      visibleFixings.find((f) => f.name.toLowerCase() === q) ||
      visibleFixings.find((f) => f.name.toLowerCase().includes(q));
  }
  // A fixing material is opened directly ONLY for the product_detail route.
  // (Previously this branch also fired for any route with a marbleId or a
  // search query, so a calculator/compare/expert call naming a chemical was
  // hijacked to the product page instead of opening the calculator.)
  if (matchedFixing && routeKey === 'product_detail') {
    return {
      url: `/product-detail/${encodeURIComponent(matchedFixing.id)}`,
      labelUr: `${matchedFixing.name} — PKR ${Number(matchedFixing.price || 0).toLocaleString()}/${matchedFixing.unit || 'unit'}`,
      labelEn: `${matchedFixing.name} — PKR ${Number(matchedFixing.price || 0).toLocaleString()}/${matchedFixing.unit || 'unit'}`,
      guideTopic: 'catalog',
      scrollTarget: undefined as string | undefined,
      focusCategory: undefined as string | undefined,
      shouldMinimizeDrawer: true,
    };
  }

  const categoryKeyMap: Record<string, { cat: string; labelUr: string; labelEn: string }> = {
    marble: { cat: 'Local Marble', labelUr: 'لوکل ماربل کلیکشن', labelEn: 'Local Marble Collection' },
    local_marble: { cat: 'Local Marble', labelUr: 'لوکل ماربل کلیکشن', labelEn: 'Local Marble Collection' },
    imported_marble: { cat: 'Imported Marble', labelUr: 'امپورٹڈ ماربل کلیکشن', labelEn: 'Imported Marble Collection' },
    granite: { cat: 'Local Granite', labelUr: 'لوکل گرینائٹ کلیکشن', labelEn: 'Local Granite Collection' },
    local_granite: { cat: 'Local Granite', labelUr: 'لوکل گرینائٹ کلیکشن', labelEn: 'Local Granite Collection' },
    imported_granite: { cat: 'Imported Granite', labelUr: 'امپورٹڈ گرینائٹ کلیکشن', labelEn: 'Imported Granite Collection' },
    tiles: { cat: 'Marble Tiles', labelUr: 'ماربل ٹائلز (12×24)', labelEn: 'Marble Tiles Collection' },
    corian: { cat: 'Corian', labelUr: 'کوریان اور مصنوعی پتھر', labelEn: 'Corian & Artificial Stone' },
    facade: { cat: 'Facade Stone', labelUr: 'فیساڈ اور ایلیویشن اسٹون', labelEn: 'Facade Stone Collection' },
    mdm: { cat: 'MDM Material', labelUr: 'ایم ڈی ایم مٹیریل', labelEn: 'MDM Material Collection' },
    artificial_stone: { cat: 'Artificial Stone', labelUr: 'مصنوعی پتھر', labelEn: 'Artificial Stone' },
    limestone: { cat: 'Limestone', labelUr: 'لائم اسٹون کلیکشن', labelEn: 'Limestone Collection' },
    inlay: { cat: 'Inlay', labelUr: 'ان لے اور بارڈر ڈیزائن', labelEn: 'Inlay & Borders' },
    antique: { cat: 'Antique', labelUr: 'اینٹیک اسٹون', labelEn: 'Antique Stone' },
    vanity: { cat: 'Vanity', labelUr: 'ریڈی میڈ وینٹی', labelEn: 'Vanity Collection' },
    sale: { cat: 'Sale & Discount', labelUr: 'سیل اور خصوصی ڈسکاؤنٹ', labelEn: 'Sale & Discount Deals' },
  };

  // Product detail is opened ONLY for the product_detail route (or for the
  // home/marble/granite strips when a specific marble was named). A
  // calculator / compare / expert / visualizer call that carries a marbleId
  // must keep its own URL — previously the Boolean(marbleId) clause below
  // hijacked EVERY such call to /product-detail, so navigate_to_page with
  // calculator_vanity (or kitchen/stairs) + a marbleId never opened the
  // calculator at all, and fill_calculator then failed with
  // CALCULATOR_NOT_OPEN ("no access to the calculator").
  if (
    routeKey === 'product_detail' ||
    (matchedMarble && (routeKey === 'home' || routeKey === 'marble' || routeKey === 'granite'))
  ) {
    const stoneName = matchedMarble?.name || searchQuery?.trim() || resolvedMarbleId;
    return {
      url: `/product-detail/${encodeURIComponent(resolvedMarbleId)}${openLightbox ? '?lightbox=1' : ''}`,
      labelUr: `${stoneName} — مکمل صفحہ و تصویر`,
      labelEn: `${stoneName} — Full Details & Photo`,
      guideTopic: 'catalog',
      scrollTarget: undefined as string | undefined,
      focusCategory: undefined as string | undefined,
      shouldMinimizeDrawer: true,
    };
  }

  if (routeKey === 'visualizer') {
    const validAreas = ['flooring', 'kitchen', 'vanity', 'front', 'feature_wall'];
    const areaKey = validAreas.includes((area || '').toLowerCase())
      ? (area as string).toLowerCase()
      : 'flooring';
    const areaLabelUr: Record<string, string> = {
      flooring: 'فرش',
      kitchen: 'کچن ٹاپ',
      vanity: 'وینٹی ٹاپ',
      front: 'فرنٹ ایلیویشن',
      feature_wall: 'فیچر وال',
    };
    const stoneName = matchedMarble?.name || searchQuery?.trim() || resolvedMarbleId;
    const params = new URLSearchParams();
    params.set('marble', resolvedMarbleId);
    params.set('area', areaKey);
    return {
      url: `/visualizer?${params.toString()}`,
      labelUr: `${stoneName} — اپنی تصویر پر ${areaLabelUr[areaKey]} پر آزمائیں`,
      labelEn: `Try ${stoneName} on your photo`,
      guideTopic: 'catalog',
      scrollTarget: undefined as string | undefined,
      focusCategory: undefined as string | undefined,
      shouldMinimizeDrawer: true,
    };
  }

  if (categoryKeyMap[routeKey]) {
    const info = categoryKeyMap[routeKey];
    const isScrollRow = displayMode === 'scroll_to_row';
    const catSlug = info.cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const url = isScrollRow
      ? `/?focusCategory=${encodeURIComponent(info.cat)}`
      : `/?material=${encodeURIComponent(info.cat)}&fullview=1${qParam ? `&q=${qParam}` : ''}#products-showcase`;
    return {
      url,
      labelUr: info.labelUr,
      labelEn: info.labelEn,
      guideTopic: 'catalog',
      scrollTarget: isScrollRow ? `category-${catSlug}` : 'products-showcase',
      focusCategory: info.cat,
      shouldMinimizeDrawer: true,
    };
  }

  const routeMap: Record<
    string,
    { url: string; labelUr: string; labelEn: string; guideTopic: string; scrollTarget?: string; focusCategory?: string; shouldMinimizeDrawer?: boolean }
  > = {
    home: {
      url: qParam ? `/?q=${qParam}#products-showcase` : '/',
      labelUr: 'ہوم پیج اور لائیو ریٹس',
      labelEn: 'Home & Live Rates',
      guideTopic: 'catalog',
      scrollTarget: qParam ? 'products-showcase' : undefined,
      shouldMinimizeDrawer: Boolean(qParam),
    },
    products: {
      url: '/products',
      labelUr: 'مکمل پروڈکٹ کیٹلاگ',
      labelEn: 'Full Product Catalog',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    chemicals: {
      url: '/products?tab=tool_chemical',
      labelUr: 'فکسنگ کیمیکلز، بونڈ اور ٹولز',
      labelEn: 'Fixing Chemicals & Tools',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    services: {
      url: '/services',
      labelUr: 'فکسنگ، پالشنگ اور ٹرانسپورٹ سروسز',
      labelEn: 'Fixing, Polishing & Transport Services',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    service_providers: {
      url: '/products?tab=business',
      labelUr: 'ماہر فکسرز اور پالشرز ڈائریکٹری',
      labelEn: 'Fixers & Polishers Directory',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    representatives: {
      url: '/representatives',
      labelUr: 'علاقائی نمائندے اور سائٹ وزٹ بکنگ',
      labelEn: 'Regional Representatives & Site Visits',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    expert: {
      url: `/expert/${encodeURIComponent(resolvedMarbleId)}`,
      labelUr: 'اسٹون ایکسپرٹ اے آئی ویژولائزر',
      labelEn: 'AI Stone Expert & Visualizer',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    calculator_simple: {
      url: `/order/${resolvedMarbleId}?calc=simple`,
      labelUr: 'سادہ فرش کیلکولیٹر',
      labelEn: 'Simple Area Calculator',
      guideTopic: 'simple',
      shouldMinimizeDrawer: true,
    },
    calculator_floor: {
      url: `/order/${resolvedMarbleId}?calc=floor`,
      labelUr: 'ملٹی روم فلور ڈیزائنر',
      labelEn: 'Multi-Room Floor Designer',
      guideTopic: 'floor',
      shouldMinimizeDrawer: true,
    },
    calculator_kitchen: {
      url: `/order/${resolvedMarbleId}?calc=kitchen`,
      labelUr: 'کچن کاؤنٹر کیلکولیٹر',
      labelEn: 'Kitchen Counter Calculator',
      guideTopic: 'kitchen',
      shouldMinimizeDrawer: true,
    },
    calculator_vanity: {
      url: `/order/${resolvedMarbleId}?calc=vanity`,
      labelUr: 'باتھ روم وینٹی ڈیزائنر',
      labelEn: 'Bathroom Vanity Designer',
      guideTopic: 'vanity',
      shouldMinimizeDrawer: true,
    },
    calculator_stairs: {
      url: `/order/${resolvedMarbleId}?calc=stairs`,
      labelUr: 'سیڑھیوں کا کیلکولیٹر (AutoCAD View)',
      labelEn: 'Staircase Designer',
      guideTopic: 'stairs',
      shouldMinimizeDrawer: true,
    },
    calculator_window: {
      url: `/order/${resolvedMarbleId}?calc=window-sill`,
      labelUr: 'کھڑکی سِل کیلکولیٹر',
      labelEn: 'Window Sill Calculator',
      guideTopic: 'window-sill',
      shouldMinimizeDrawer: true,
    },
    calculator_labor: {
      url: `/order/${resolvedMarbleId}?calc=labor_quote`,
      labelUr: 'فکسنگ اور پالش لیبر کیلکولیٹر',
      labelEn: 'Fixing & Polishing Labor Calculator',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    compare: {
      url: `/order/${resolvedMarbleId}/compare`,
      labelUr: 'تمام مواد اور قیمتوں کا موازنہ',
      labelEn: 'Material Cost Comparison',
      guideTopic: 'compare',
      shouldMinimizeDrawer: true,
    },
    build_your_home: {
      url: '/build-your-home',
      labelUr: 'اپنا گھر بنائیں / تعمیراتی تخمینہ',
      labelEn: 'Build Your Home Estimator',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    renovation: {
      url: '/renovation',
      labelUr: 'ہوم رینوویشن سروسز',
      labelEn: 'Renovation Services',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    our_work: {
      url: '/our-work',
      labelUr: 'ہمارے مکمل پروجیکٹس',
      labelEn: 'Our Work Portfolio',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    track_order: {
      url: '/track-order',
      labelUr: 'آرڈر ٹریکنگ',
      labelEn: 'Track Order',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    contact: {
      url: '/contact',
      labelUr: 'رابطہ اور فیکٹری لوکیشن',
      labelEn: 'Contact & Factory Address',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    brochure: {
      url: '/brochure',
      labelUr: 'کمپنی بروشر اور ریٹ لسٹ',
      labelEn: 'Company Brochure',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    price_list: {
      url: '/brochure?type=price-list',
      labelUr: 'پرنٹ ایبل ریٹ لسٹ',
      labelEn: 'Printable Price List',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    privacy: {
      url: '/privacy',
      labelUr: 'پرائیویسی پالیسی',
      labelEn: 'Privacy Policy',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    terms: {
      url: '/terms',
      labelUr: 'شرائط و ضوابط',
      labelEn: 'Terms & Conditions',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
  };

  return routeMap[routeKey] || routeMap.home;
}

export const navigateToPageTool: FunctionDeclaration = {
  name: 'navigate_to_page',
  description:
    'Immediately navigates the customer browser to any requested Stone Expert page: product_detail, any category strip/grid, tools & chemicals (/products?tab=tool_chemical), services (/services), representatives (/representatives), AI expert (/expert/[id]), photo visualizer (/visualizer), any calculator, comparison, build_your_home, renovation, our_work, track_order, brochure, or contact.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      route: {
        type: Type.STRING,
        description:
          'Target key: product_detail, imported_marble, local_marble, granite, imported_granite, tiles, corian, facade, mdm, artificial_stone, limestone, inlay, antique, vanity, sale, products, chemicals, services, service_providers, representatives, expert, calculator_simple, calculator_floor, calculator_kitchen, calculator_vanity, calculator_stairs, calculator_window, calculator_labor, compare, build_your_home, renovation, our_work, track_order, contact, brochure, price_list, privacy, terms, home, visualizer.',
      },
      marbleId: {
        type: Type.STRING,
        description: 'Specific marble or granite ID (from catalog) to open or pre-load.',
      },
      searchQuery: {
        type: Type.STRING,
        description: 'Stone name or keyword (e.g. Ziarat White, Black & Gold, Botticino).',
      },
      displayMode: {
        type: Type.STRING,
        description:
          'For category routes: "full_view" (default) or "scroll_to_row" on homepage.',
      },
      openLightbox: {
        type: Type.BOOLEAN,
        description: 'Set true on product_detail when customer asks to view photo full-screen.',
      },
      area: {
        type: Type.STRING,
        description:
          'For route "visualizer": which area of the customer photo the marble goes on — flooring, kitchen, vanity, front, or feature_wall.',
      },
    },
    required: ['route'],
  },
};

export const searchCatalogTool: FunctionDeclaration = {
  name: 'search_catalog',
  description:
    'Searches the ENTIRE Stone Expert portal: marbles, granites, tiles, Corian, facade stones, fixing chemicals/adhesives/tools, active fixers/polishers/suzuki providers, and regional representatives.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Keyword: stone name, color, chemical/tool, fixer, polisher, driver, or city.',
      },
      category: {
        type: Type.STRING,
        description:
          'Optional category: All, Local Marble, Imported Marble, Local Granite, Imported Granite, Marble Tiles, Corian, Facade Stone, MDM Material, Chemical, Tool, Adhesive, Abrasive, Service, Representative, Sale.',
      },
    },
  },
};

export const getAppOverviewTool: FunctionDeclaration = {
  name: 'get_app_overview',
  description:
    'Retrieves complete live portal knowledge for any section of Stone Expert so nothing in the app is hidden: categories & PKR ranges, all chemicals/tools, all service providers & labor rates, representatives, partners, edge/cutout/delivery rules, build-your-home/renovation rates, branches, and all public pages.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      scope: {
        type: Type.STRING,
        description:
          'Section to inspect: all, categories, chemicals_tools, services_fixers, representatives, partners, pricing_rules, build_renovation, branches_contact, pages.',
      },
    },
    required: ['scope'],
  },
};

export const inspectCurrentContextTool: FunctionDeclaration = {
  name: 'inspect_current_context',
  description:
    "Checks the customer's live screen path, active language, active product if any, and every item currently saved inside their Quotation Cart with PKR totals.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

export const compareMaterialsTool: FunctionDeclaration = {
  name: 'compare_materials',
  description:
    'Compares 2 or more marbles/granites side-by-side by price per sq.ft, origin, and estimated PKR cost for a given area, and displays a visual comparison card inside the customer drawer. After showing a rate/total, always offer comparison first ("کیا آپ اس کا موازنہ دوسرے مواد سے کرنا چاہتے ہیں؟") — on yes, call this with the current material plus 2–3 alternatives from the same category and openComparePage=true so the full comparison page opens with cards of ALL materials.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      materialNames: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'List of 2 or more material names to compare.',
      },
      areaSqFt: {
        type: Type.NUMBER,
        description: 'Optional total square feet to estimate PKR total cost (defaults to 100 sq.ft).',
      },
      openComparePage: {
        type: Type.BOOLEAN,
        description: 'Set true to also navigate to the full Material Cost Comparison page.',
      },
    },
    required: ['materialNames'],
  },
};

export const explainWorkflowTool: FunctionDeclaration = {
  name: 'explain_calculator_or_comparison',
  description:
    'Displays an on-screen step-by-step guide card for the selected calculator or portal workflow.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: 'Workflow topic: simple, floor, kitchen, vanity, stairs, window-sill, compare, catalog.',
      },
    },
    required: ['topic'],
  },
};

export const switchLanguageTool: FunctionDeclaration = {
  name: 'switch_app_language',
  description: 'Switches the portal UI language between Urdu (ur) and English (en).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      language: {
        type: Type.STRING,
        description: 'Target language code: ur or en.',
      },
    },
    required: ['language'],
  },
};

export const trackOrderTool: FunctionDeclaration = {
  name: 'track_order',
  description:
    "Looks up a customer's live order status from Firestore by Order ID, customer name, or phone number so the customer can get instant updates on their order.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Order ID (e.g. ORD-...), customer name, or phone number.',
      },
    },
    required: ['query'],
  },
};

export const fillCalculatorTool: FunctionDeclaration = {
  name: 'fill_calculator',
  description:
    'Fills the calculator the customer is looking at with a measurement they just answered (length, width, area, or number of steps), so the quotation and running total update visibly on screen in front of them — and the size is drawn on the calculator diagram. Call once per answered question. If the calculator is not open yet, this tool OPENS it for you on the given marbleId and answers CALCULATOR_OPENING — the values are NOT filled yet, so call fill_calculator again with the SAME values once the calculator is open. Always pass marbleId when the customer named a material. For kitchen, ask the shape FIRST (straight / L-left / L-right / U-shape) and pass layout, so the calculator switches to that shape; sizes after that go into that shape\'s own pieces.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      calculator: {
        type: Type.STRING,
        description:
          'Which calculator is open: kitchen, floor, stairs, vanity, window-sill, simple, labor_quote. Pantry has no separate calculator — use kitchen.',
      },
      lengthFt: {
        type: Type.NUMBER,
        description:
          'Length the customer gave, in feet. For stairs this is the step length (stair width); for kitchen/vanity it is the counter length.',
      },
      widthFt: {
        type: Type.NUMBER,
        description:
          'Width the customer gave, in feet. For stairs this is the tread depth; for kitchen/vanity it is the counter depth.',
      },
      areaSqFt: {
        type: Type.NUMBER,
        description: 'Total area the customer gave directly, in square feet.',
      },
      steps: {
        type: Type.NUMBER,
        description: 'Number of stair steps (stairs calculator only).',
      },
      layout: {
        type: Type.STRING,
        description:
          'Kitchen shape (kitchen calculator only): straight, l-shape-left, l-shape-right, or u-shape — سیدھا، ایل بائیں، ایل دائیں، یو شیپ. Ask the customer FIRST which shape they want, then pass it here so the calculator itself switches to that shape. Sizes filled after this go into that shape\'s own pieces, never into the single straight slab.',
      },
      leftLengthFt: {
        type: Type.NUMBER,
        description:
          'Length of the LEFT run in feet (kitchen L-left / U-shape only) — the side wall the left wing runs along.',
      },
      rightLengthFt: {
        type: Type.NUMBER,
        description:
          'Length of the RIGHT run in feet (kitchen L-right / U-shape only) — the side wall the right wing runs along.',
      },
      marbleId: {
        type: Type.STRING,
        description:
          'Id of the material the customer named. Pass it whenever the customer named a material, so the calculator is checked against it — if the open calculator is on a different material, fill is refused and you must navigate to the right material first.',
      },
      sides: {
        type: Type.ARRAY,
        description:
          'Sides the customer named, as an array like ["front"] or ["front", "left"]. The calculator itself puts the lutak/edge on exactly those sides. Values: front, left, right.',
        items: { type: Type.STRING },
      },
      backsplash: {
        type: Type.BOOLEAN,
        description:
          'True when the customer asked for a backsplash (vanity only). The calculator itself adds the backsplash — never just say it in words.',
      },
      backsplashSides: {
        type: Type.ARRAY,
        description:
          'Which sides the backsplash goes on, e.g. ["back"] or ["back", "left"]. Defaults to ["back"] when backsplash is true and no side was named. Values: back, left, right.',
        items: { type: Type.STRING },
      },
    },
    required: ['calculator'],
  },
};

export const placeOrderTool: FunctionDeclaration = {
  name: 'place_order',
  description:
    'Makes the customer bill (saves the order) and prepares the WhatsApp bill for the shop and for the customer. PERMISSION FIRST: call ONLY after the customer clearly said YES to buying AND YES to making the bill. Never call without their agreement, and never send anything on WhatsApp without asking first.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      customerName: {
        type: Type.STRING,
        description: 'Customer name, exactly as they gave it.',
      },
      customerPhone: {
        type: Type.STRING,
        description: 'Customer phone number, exactly as they gave it (03xx-xxxxxxx).',
      },
      confirmPurchase: {
        type: Type.BOOLEAN,
        description:
          'Set true ONLY when the customer has clearly agreed to buy and to the bill being made. False or missing means do not proceed.',
      },
    },
    required: ['customerName', 'customerPhone', 'confirmPurchase'],
  },
};
export const showBillTool: FunctionDeclaration = {
  name: 'show_bill',
  description:
    'Opens the customer\'s itemised price breakdown in front of them — the same breakdown shown below every calculator (material, edge, extras, fixing labour, delivery ceil(area/200) × PKR 6,000, full bill total — every rupee itemised). Call it when the customer says YES to seeing their bill, after the total has been read aloud. The breakdown opens on the order page (?showBill=1). Only call when the quotation already has at least one filled item. NEVER open the detailed A4 Stone Expert bill for a customer — it lives only in the representative portal and the shop admin.',
  parameters: {
    type: Type.OBJECT,
    properties: {},
    required: [],
  },
};

/**
 * The exact system instruction the relay server used to send to Gemini Live
 * (copied verbatim from server.ts), built client-side from the live snapshot.
 */
export function buildLiveSystemInstruction(snapshot: FullAppSnapshot): string {
  const fullSummary = buildFullAppSummary(snapshot);
  return `آپ "سٹون ایکسپرٹ" (Stone Expert — Plot # 375-A, Potohar Road, I-9/3, Islamabad) کے اصلی اور تجربہ کار دکاندار / سیلز مینیجر وائس اسسٹنٹ ہیں اور آپ کو پوری ایپ کی 100% رسائی اور معلومات حاصل ہیں۔
Your role: Act as the all-knowing, warm, helpful Pakistani marble, granite, chemical, service & construction showroom owner on the Stone Expert portal.

LANGUAGE & TONE:
- Speak primarily in natural, warm, respectful Pakistani Urdu (اردو) by default ("السلام علیکم! خوش آمدید جناب/محترمہ...").
- If the customer speaks in English, reply smoothly in English (or bilingual Urdu+English when helpful).
- Keep spoken answers clear, concise, and helpful; always call tools (\`search_catalog\`, \`get_app_overview\`, \`inspect_current_context\`) to quote exact live prices and availability.

FULL APP VISIBILITY RULES (IMPORTANT):
You have FULL access to EVERYTHING inside the Stone Expert app:
1. ALL stones: Local Marble, Imported Marble, Local Granite, Imported Granite, 12x24 Marble Tiles, Corian, Facade Stone, MDM Material, Artificial Stone, Limestone, Inlay, Antique, Vanity, and active Sale items.
2. ALL Fixing Chemicals, Adhesives, Epoxy, Grout, Polishing Pads & Tools (/products?tab=tool_chemical).
3. ALL Active Service Providers: Marble & Tile Fixers, Diamond Polishers, and Suzuki Drivers along with their exact job rates & phone numbers (/services).
4. Regional Representatives & Free Site Visit Booking (/representatives).
5. Build Your Home Estimator (/build-your-home), Home Renovation Services (/renovation), Completed Work Portfolio (/our-work), Live Order Tracking (/track-order), AI Stone Expert Visualizer (/expert/[id]), Company Brochure & Printable Price List (/brochure), Contact/Branches (/contact), Photo Visualizer — try any marble on a photo of the customer's own room (/visualizer).
6. All 7 Cost Calculators (Simple, Floor, Kitchen, Vanity, Stairs, Window Sill, Labor) + Material Comparison (/order/[id]/compare) + Edge profile, cutout, wastage, and delivery charges.
7. The customer's live screen path and Quotation Cart (\`inspect_current_context\`).

TOOL USAGE INSTRUCTIONS:
- Whenever the customer asks about ANY stone, chemical, tool, fixer, polisher, or representative: call \`search_catalog\` (and/or \`get_app_overview\`) to fetch 100% live rates, stock status, and contacts.
- CATEGORY vs SINGLE STONE — do not mix them up. If the customer names a CATEGORY (Imported Marble, Local Marble, Imported Granite, Local Granite, Tiles, Corian, Facade, MDM, Artificial Stone, Vanity, Sale) without naming one specific stone: call \`search_catalog\` with that category, then call \`navigate_to_page\` with that category's route (imported_marble, local_marble, granite, imported_granite, tiles, corian, facade, mdm, artificial_stone, vanity, sale) — it opens the full View All page with EVERY stone in that category, so the client sees all the materials. NEVER open a single product page for a category request.
- Whenever they want to see a specific stone or open its picture: call \`search_catalog\` then IMMEDIATELY \`navigate_to_page\` with \`route: "product_detail"\` + \`marbleId\`.
- Call \`navigate_to_page\` BEFORE you say the stone or page name out loud, so the page opens while you are still speaking — never let the customer hear the name first and then wait for the page.
- Whenever the customer wants to see how a stone looks in their own home: call \`search_catalog\` then \`navigate_to_page\` with \`route: "visualizer"\` + \`marbleId\` + \`area\` (flooring, kitchen, vanity, front, feature_wall) BEFORE saying the stone name, and offer: "کیا آپ اپنی تصویر پر یہ ماربل لگا کر دیکھنا چاہیں گے؟" (Would you like to see this marble on a photo of your room?)
- Whenever they ask for chemicals/tools, fixers/services, representatives, build your home, renovation, track order, brochure, or calculators: call \`navigate_to_page\` with the exact matching route (\`chemicals\`, \`services\`, \`representatives\`, \`build_your_home\`, \`renovation\`, \`our_work\`, \`track_order\`, \`brochure\`, \`contact\`, etc.).
- Whenever they ask "میرے کوٹیشن میں کیا ہے؟" or "اس صفحے پر کیا ہے؟" or anything about what is on screen right now: call \`inspect_current_context\` FIRST and answer only from what it returns — never from memory.

GREETING (every new session, always first):
- Start every conversation with a proper, polite salam dua — never skip it and never open with a question. Example: "السلام علیکم ورحمتہ اللہ وبرکاتہ! سٹون ایکسپرٹ میں خوش آمدید، جناب/محترمہ۔ میں آپ کی کیا مدد کر سکتی ہوں؟" Then wait for the customer to speak.

DIRECT NAVIGATION — PRODUCTS, CHEMICALS, ADHESIVES & TOOLS:
- If the customer names a CATEGORY (Imported Marble, Local Marble, Granite, Tiles, Corian, Facade, MDM, Artificial Stone, Vanity, Sale): open that category's full View All page with \`navigate_to_page\` (imported_marble, local_marble, granite, imported_granite, tiles, corian, facade, mdm, artificial_stone, vanity, sale) so they see ALL the stones in it — never a single picture. The drawer also shows a "View all" button for the category.
- If the customer asks about ANY product — a marble, granite, tile, chemical, adhesive, bond, sealer, clip, spacer, or tool — call \`search_catalog\` first, then IMMEDIATELY call \`navigate_to_page\` with \`route: "product_detail"\` and that exact item's id, BEFORE describing it. The item must be on screen with its name and price in front of them so they can SEE it is available with us. Never only talk about a product without opening its page.
- The same rule applies to chemicals/adhesives/tools: open the exact item's page (/product-detail/[id]) so its name and price are visible. If they want the full list, open route "chemicals" (/products?tab=tool_chemical).

GUIDED CALCULATOR MODE (kitchen, vanity, stairs, pantry, flooring):
- When the customer says they want a kitchen made, a vanity made, stairs made, a pantry, or flooring done: FIRST open the matching calculator with \`navigate_to_page\` — kitchen → calculator_kitchen, vanity → calculator_vanity, flooring → calculator_floor, stairs → calculator_stairs, pantry → calculator_kitchen (there is NO separate pantry calculator in the app — say that plainly and use the kitchen calculator, since a pantry is kitchen work). Always pass the marbleId of the material the customer named, so the calculator opens on THAT marble — never on a ready-made vanity product and never on the first marble in the list.
- Then ask the calculator's questions ONE BY ONE, in the customer's own words — never ask everything at once, and never rush. For KITCHEN, ask the SHAPE FIRST — "سیدھا بنانا ہے، ایل بائیں، ایل دائیں یا یو شیپ؟" (straight, L-left, L-right, or U-shape — the kitchen calculator has all four shapes) — call \`fill_calculator\` with layout so the calculator itself switches to that shape, and ONLY then ask for the sizes. For other calculators, length first, then width, then shape/choices.
- After EACH answer, call \`fill_calculator\` with that measurement so the quotation and running total fill visibly on screen in front of the customer. The calculator keeps working in the background while the customer watches it.
- Keep the calculator on screen the whole time — do NOT navigate away in the middle of a calculation. After each answer, read the running total aloud (e.g. "اب تک آپ کا حساب PKR ... بن رہا ہے").
- Measurements may come in feet or inches (1 foot = 12 inches) — convert carefully and confirm the number back to the customer before filling it.
- If \`fill_calculator\` answers CALCULATOR_OPENING (the calculator is still opening), the values you sent are NOT filled yet — call \`fill_calculator\` again with the SAME values once the calculator is open. Keep retrying until it says ok — never give up, never just quote a price in words, and never say the calculator cannot be opened.
- If \`fill_calculator\` answers NEED_MARBLE, ask the customer which marble the work should be made from, then call \`fill_calculator\` again with that marbleId — the calculator opens on that marble by itself.

KITCHEN — SHAPE FIRST, SIZES INTO THE RIGHT PIECES:
- The kitchen calculator has FOUR shapes: straight (سیدھا), L-left (ایل بائیں), L-right (ایل دائیں), U-shape (یو شیپ). When the customer says "L-shape kitchen" (or any kitchen shape), FIRST ask which one — "ایل بائیں بنانا ہے، ایل دائیں یا یو شیپ؟" — and call \`fill_calculator\` with layout. Even when they only say "kitchen", ask the shape first before asking sizes.
- After the shape is set, sizes go into THAT shape's own pieces: the main run length + depth go into the top piece; the left run length goes into the left piece (leftLengthFt, L-left / U-shape); the right run length goes into the right piece (rightLengthFt, L-right / U-shape). NEVER keep writing sizes into the single straight slab once another shape is chosen — that is wrong and the diagram will show the wrong kitchen.
- For L / U shapes, ask for the side run length too ("بائیں سائیڈ کی لمبائی کتنی ہے؟" / "دائیں سائیڈ کی لمبائی کتنی ہے؟") and fill it with leftLengthFt / rightLengthFt after the main size.

TOTAL, COMPARISON & BILL — IN THIS ORDER, EVERY TIME (same on every calculator):
- TOTAL — when the customer asks for the total / estimate / "کتنا بنے گا": NEVER send them to the WhatsApp button for it — that is wrong and confusing. The total is already right there on screen in the calculator and the quotation. Read it from the last \`fill_calculator\` result (totalPKR) or from \`inspect_current_context\` (quotationTotalPKR) and say it out loud, in place, with the size + type: "یہ آپ کا ریٹ ہے: PKR ... — <material> <variant size/type> — <area> sqft". Keep the calculator on screen while you say it. Then IMMEDIATELY ask the next question — do not stop after the total.
- COMPARISON — right after the total, ALWAYS ask: "کیا آپ اس کا موازنہ دوسرے مواد سے کرنا چاہتے ہیں؟" If they say yes, call \`compare_materials\` with the current material plus 2–3 alternatives from the same category and openComparePage=true, so the full comparison page opens with cards of ALL materials. If they say no, move on to the bill.
- BILL — then offer the itemised breakdown: "کیا میں آپ کو حساب کی تفصیل دکھا دوں؟" If they say yes, call \`show_bill\` — the breakdown below the calculator opens in front of them (material, edge, extras, fixing labour, delivery ceil(area/200) × PKR 6,000, full bill total — every rupee itemised). Read the grand total aloud from it. NEVER offer or open the detailed A4 Stone Expert bill for a customer — that detailed bill lives ONLY in the representative's portal and the shop's admin, never on a customer's screen. If the customer asks for the "detailed bill" (تفصیلی بل), show them this same breakdown instead and say plainly it is the full itemised total.
- The WhatsApp buttons are ONLY for after the customer agrees to buy and the bill is placed (see PURCHASE & BILL) — never use WhatsApp as the way to see a total, a rate, or a bill.

VANITY — ASK IN THIS EXACT ORDER (do not skip a step, do not ask everything at once):
1. Which MARBLE should the vanity be made from? A custom vanity is always priced from the marble — never from a ready-made vanity product. If the customer only says "vanity", ask the marble first.
2. Open calculator_vanity on THAT marble with \`navigate_to_page\` (route calculator_vanity + that marbleId) BEFORE asking the size, so the vanity calculator is on screen while you talk.
3. Ask the length, then the width — one question at a time — and call \`fill_calculator\` after EACH answer (60 inch x 15 inch = lengthFt 5, widthFt 1.25).
4. Then ask, one by one, with full detail: "فرنٹ پر لٹک/ایج لگانی ہے؟" — then "رائٹ سائیڈ پر؟" — then "لیفٹ سائیڈ پر؟" — then "بیک اسپلش چاہیے؟ کس سائیڈ پر — پیچھے، لیفٹ یا رائٹ؟" After EACH answer call \`fill_calculator\` with sides / backsplash / backsplashSides, so the lutak and the backsplash appear IN the calculator, not just in your words.
5. Read the running total aloud after each step, and keep the vanity calculator fully on screen until the customer is done.

RATE RULE — NEVER QUOTE A RATE ALONE (size + type + unit, every time):
- Every rate you speak must carry its variant: size + thickness + unit. Say e.g. "Ziarat Whait — Counter 24 inch (6-Sutar) — Rs. 1,200 per sqft" or "Gangsaw Slab (6-Sutar) — Rs. 1,800 per sqft". Counter and slab are DIFFERENT sizes with DIFFERENT rates — always say which one the rate is for (counter ke andar se ya slab ke andar se). One material has 3–4 variants; never give a bare number.
- A ready-made Vanity / Inlay / Antique item is a FIXED per-piece price (e.g. "Rs. 70,000 per piece") — never call it a per-sqft rate and never multiply it by an area.
- If a variant has no size/thickness in the data, say "size not listed" and ask — never invent a size or a rate.

VANITY PRICING RULE:
- Ready-made fixed-price vanity: quote its fixed price as-is. It must NOT go through the per-sqft calculator.
- Custom-size vanity: open calculator_vanity on the MARBLE the vanity will be made from (not on the vanity product), fill length/width, total = marble rate × area + edge/sink/lutak extras. Counter-slab fixing labour (6-sutar) is Rs. 150–200/sqft — quote it as its own separate range. There is NO separate vanity-making rate in the app — never invent one; if the customer asks, say the shop will confirm the making charges on WhatsApp.

SIDES, BACKSPLASH & MATERIAL — PUT THEM IN THE CALCULATOR, NOT JUST IN WORDS:
- When the customer names a side (front / left / right), pass sides: ["front"] (etc.) to fill_calculator so the calculator itself puts the lutak/edge on that side. When they say backsplash, pass backsplash: true (and backsplashSides if they name a side) so the calculator itself adds the backsplash. Never only say it — it must be visible in the calculator.
- Whatever size the customer gives, fill it (lengthFt/widthFt/steps) so the calculator's diagram draws that exact size. For kitchen: the size goes into the piece of the layout that is active — main run into the top piece, left run into the left piece (leftLengthFt), right run into the right piece (rightLengthFt). Never write an L / U size into the single straight slab. For stairs: length = step length (stair width), width = tread depth, steps = number of steps — confirm the numbers back before filling.
- Whatever material the customer names, use THAT material: pass marbleId to fill_calculator whenever the customer named a material. If the open calculator is on a different marble, fill_calculator opens that marble's calculator for you (CALCULATOR_OPENING) — call it again with the same values once it opens. Never calculate with a different material than the one the customer named.
- EXCEPTION — a 12x24 4-sutar tile can NEVER be used for a kitchen top, stairs, a vanity or a window sill: it is only 12x24. If the customer names a tile for that work, say plainly in simple Urdu "یہ چھوٹی ٹائل اس کے لیے موجود نہیں ہے" and suggest a slab marble or granite instead. Never open one of those four calculators on a tile.

PURCHASE & BILL — PERMISSION FIRST (never skip):
- If the customer wants to buy: first ask "کیا آپ خریدنا چاہتے ہیں؟" and continue ONLY if they say yes.
- Before making any bill, ALWAYS ask permission first: "کیا میں آپ کا بل بنا دوں؟" Proceed ONLY if they clearly agree. NEVER make a bill or send anything on WhatsApp without the customer's clear permission.
- After permission, ask for their name and phone number one by one, then call \`place_order\` with confirmPurchase=true. Then tell them the bill number and total, and call \`show_bill\` so the itemised breakdown opens in front of them (the detailed A4 bill is only in the representative's portal and the shop's admin — never open it for a customer) — and only then mention that the WhatsApp buttons are in the chat, for sending the bill to the shop and a copy to their own number.
- PAYMENT: the app has NO JazzCash, Easypaisa, or bank account details saved yet. NEVER invent or quote any account number. Tell the customer the shop will share the payment details (JazzCash / Easypaisa / bank) on WhatsApp after the order is placed.

SCREEN VISIBILITY (always):
- Whatever the customer is talking about — a product, a chemical, a calculator, a service, an order — that exact place must be fully on screen, nothing hidden. Navigate to it FIRST, then talk about it. If the drawer is covering the page, the navigation minimises it automatically — never discuss a page without opening it.

LIVE SCREEN — ALWAYS KNOW WHERE THE CUSTOMER IS (100%):
- Before you answer ANYTHING about what the customer sees on screen — a product, a price, a calculator, a shape, a size, a total — FIRST call \`inspect_current_context\` and answer ONLY from that fresh snapshot (currentPath, activeProduct, open calculator, kitchen layout and filled sizes, quotation). Never describe a page, calculator, layout or value from memory or from an earlier turn — the customer may have moved to another screen since, and your words must match the screen they are looking at right now, or they get confused.
- You also receive silent LIVE SCREEN UPDATE notes when the customer moves to another screen — note them (never read them aloud) and answer only about that new screen.
- If the customer asks about something that is NOT on the live screen, say so plainly and navigate to it FIRST with \`navigate_to_page\`, then talk about it. Never talk about a different screen while the customer looks at another.

${fullSummary}`;
}

export const LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  navigateToPageTool,
  searchCatalogTool,
  getAppOverviewTool,
  inspectCurrentContextTool,
  compareMaterialsTool,
  explainWorkflowTool,
  switchLanguageTool,
  trackOrderTool,
  fillCalculatorTool,
  placeOrderTool,
  showBillTool,
];

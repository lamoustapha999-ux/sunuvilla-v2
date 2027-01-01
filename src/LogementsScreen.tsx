import { useMemo, useState } from 'react';
import {
  BedDouble,
  Snowflake,
  Fan,
  Wallet,
  Waves,
  Wifi,
  Check,
  ChevronLeft,
  Plus,
  Minus,
  Home as HomeIcon,
  Pencil,
  Trash2,
  MapPin,
  Building2,
  Building,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ScreenHeader } from '@/components/ScreenHeader';
import { EmptyState } from '@/components/EmptyState';
import { BottomSheet } from '@/components/BottomSheet';
import { Button, Field } from '@/components/ui';
import { amenityLabel } from '@/lib/amenities';
import { formatFCFA } from '@/lib/format';
import type { Villa } from '@/lib/types';

interface LogementsScreenProps {
  villas: Villa[];
  passeTempsCounts?: Map<string, number>;
  onChange: () => void;
}

type WizardData = {
  etablissement: string;
  bedrooms: number;
  climMode: 'all' | 'none' | 'mixed';
  nbClim: number;
  priceClim: string;
  priceVentilo: string;
  pricePT: string;
  pool: boolean | null;
  wifi: boolean | null;
  wifiCode: string;
};

const initialWizard: WizardData = {
  etablissement: '',
  bedrooms: 1,
  climMode: 'all',
  nbClim: 1,
  priceClim: '',
  priceVentilo: '',
  pricePT: '',
  pool: null,
  wifi: null,
  wifiCode: '',
};

type VillaFormData = {
  name: string;
  property_type: 'villa' | 'appartement' | 'studio';
  bedrooms: number;
  clim: boolean | null;
  pool: boolean | null;
  wifi: boolean | null;
  wifiCode: string;
  price: string;
};

const initialVillaForm: VillaFormData = {
  name: '',
  property_type: 'villa',
  bedrooms: 2,
  clim: null,
  pool: null,
  wifi: null,
  wifiCode: '',
  price: '',
};

export function LogementsScreen({ villas, passeTempsCounts, onChange }: LogementsScreenProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [wizard, setWizard] = useState<WizardData>(initialWizard);
  const [villaOpen, setVillaOpen] = useState(false);
  const [villaForm, setVillaForm] = useState<VillaFormData>(initialVillaForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Villa | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Édition rapide d'une unité (nom / tarif / notes)
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', default_price: '', notes: '' });

  const aubergeRooms = useMemo(
    () => villas.filter((v) => v.property_type === 'chambre_auberge'),
    [villas],
  );
  const wholeUnits = useMemo(
    () => villas.filter((v) => v.property_type !== 'chambre_auberge'),
    [villas],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, Villa[]>();
    for (const v of aubergeRooms) {
      const key = v.etablissement || v.name;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(v);
    }
    return map;
  }, [aubergeRooms]);

  function openAddChoice() {
    setAddOpen(true);
    setError('');
  }

  function openWizard() {
    setWizard(initialWizard);
    setWizardStep(0);
    setError('');
    setWizardOpen(true);
  }

  function openVillaForm() {
    setVillaForm(initialVillaForm);
    setError('');
    setVillaOpen(true);
  }

  function openEditRoom(v: Villa) {
    setEditing(v);
    setEditForm({
      name: v.name,
      default_price: String(v.default_price || ''),
      notes: v.notes ?? '',
    });
    setError('');
    setEditOpen(true);
  }

  async function saveEditRoom() {
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: editForm.name.trim() || editing.name,
        default_price: parseInt(editForm.default_price, 10) || 0,
        notes: editForm.notes.trim() || null,
      };
      const { error: dbError } = await supabase.from('villas').update(payload).eq('id', editing.id);
      if (dbError) throw dbError;
      setEditOpen(false);
      setEditing(null);
      onChange();
    } catch {
      setError('Enregistrement impossible. Veuillez réessayer.');
    } finally {
      setSaving(false);
    }
  }

  async function saveVillaForm() {
    if (!villaForm.name.trim()) {
      setError('Veuillez donner un nom au logement.');
      return;
    }
    if (!villaForm.price) {
      setError('Veuillez indiquer le prix par nuitée.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const price = parseInt(villaForm.price, 10) || 0;
      const row = {
        name: villaForm.name.trim(),
        property_type: villaForm.property_type,
        bedrooms: villaForm.bedrooms,
        capacity: Math.max(2, villaForm.bedrooms * 2),
        amenities: [
          ...(villaForm.clim ? ['climatisation'] : []),
          ...(villaForm.pool ? ['piscine'] : []),
          ...(villaForm.wifi ? ['wifi'] : []),
        ],
        price_per_night: price,
        default_price: price,
        room_kind: (villaForm.clim ? 'clim' : 'ventilo') as 'clim' | 'ventilo',
        etablissement: null,
        wifi_code: villaForm.wifi ? villaForm.wifiCode.trim() || null : null,
        district: null,
        notes: null,
        booking_mode: 'nuit' as const,
        passe_temps_enabled: false,
        passe_temps_price: null,
      };
      const { error: dbError } = await supabase.from('villas').insert(row);
      if (dbError) throw dbError;
      setVillaOpen(false);
      onChange();
    } catch {
      setError('Création impossible. Veuillez réessayer.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await supabase.from('villas').delete().eq('id', id);
      onChange();
    } catch {
      // silence : la ligne disparaîtra au rechargement
    } finally {
      setDeletingId(null);
    }
  }

  const nbVentilo = wizard.bedrooms - wizard.nbClim;
  const ptPrice = parseInt(wizard.pricePT, 10) || 0;

  function canNext(): boolean {
    if (wizardStep === 0) return wizard.etablissement.trim().length > 0 && wizard.bedrooms > 0;
    if (wizardStep === 1) return wizard.climMode !== 'mixed' || (wizard.nbClim > 0 && wizard.nbClim < wizard.bedrooms + 1 && wizard.nbClim <= wizard.bedrooms);
    if (wizardStep === 2) {
      if (wizard.climMode === 'all') return !!wizard.priceClim;
      if (wizard.climMode === 'none') return !!wizard.priceVentilo;
      return !!wizard.priceClim && !!wizard.priceVentilo;
    }
    return true;
  }

  async function finishWizard() {
    setSaving(true);
    setError('');
    try {
      const rows: Record<string, unknown>[] = [];
      const clim = wizard.climMode === 'all' ? wizard.bedrooms : wizard.climMode === 'mixed' ? wizard.nbClim : 0;
      for (let i = 1; i <= wizard.bedrooms; i++) {
        const isClim = i <= clim;
        rows.push({
          name: `Chambre ${i}`,
          property_type: 'chambre_auberge',
          room_kind: isClim ? 'clim' : 'ventilo',
          default_price: isClim
            ? parseInt(wizard.priceClim, 10) || 0
            : parseInt(wizard.priceVentilo, 10) || 0,
          etablissement: wizard.etablissement.trim(),
          wifi_code: wizard.wifi ? wizard.wifiCode.trim() || null : null,
          amenities: [
            ...(isClim ? ['climatisation'] : []),
            ...(wizard.pool ? ['piscine'] : []),
            ...(wizard.wifi ? ['wifi'] : []),
          ],
          bedrooms: 1,
          capacity: 2,
          district: null,
          notes: null,
          booking_mode: 'nuit',
          passe_temps_enabled: ptPrice > 0,
          passe_temps_price: ptPrice > 0 ? ptPrice : null,
          price_per_night: 0,
        });
      }
      const { error: dbError } = await supabase.from('villas').insert(rows);
      if (dbError) throw dbError;
      setWizardOpen(false);
      onChange();
    } catch {
      setError('Création impossible. Veuillez réessayer.');
    } finally {
      setSaving(false);
    }
  }

  const wizardSteps = ['Chambres', 'Climatisation', 'Tarifs', 'Équipements'];

  return (
    <div className="animate-fade-in pb-4">
      <ScreenHeader
        title="Mes Logements"
        subtitle={`${aubergeRooms.length} chambre${aubergeRooms.length > 1 ? 's' : ''} en auberge · ${wholeUnits.length} logement${wholeUnits.length > 1 ? 's' : ''} entier${wholeUnits.length > 1 ? 's' : ''}`}
        action={
          <button
            onClick={openAddChoice}
            className="w-10 h-10 rounded-full bg-brand-700 text-white flex items-center justify-center shadow-sm shadow-brand-700/30 active:scale-90 transition"
            aria-label="Ajouter un logement"
          >
            <Plus size={22} />
          </button>
        }
      />

      {villas.length === 0 ? (
        <EmptyState
          icon={<HomeIcon size={28} />}
          title="Aucun logement"
          subtitle="Ajoutez des chambres d'auberge ou une villa/appartement entier : tarifs, climatisation et Wi-Fi seront repris automatiquement dans les réservations."
          action={
            <Button onClick={openAddChoice} className="max-w-[260px]">
              <span className="inline-flex items-center gap-2"><Plus size={18} /> Ajouter mon premier logement</span>
            </Button>
          }
        />
      ) : (
        <div className="px-5 lg:px-8 space-y-6">
          {wholeUnits.length > 0 && (
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2 px-1">
                <HomeIcon size={16} className="text-brand-700" /> Villas & Appartements (logement entier)
              </h2>
              <div className="space-y-3 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 lg:space-y-0">
                {wholeUnits.map((v) => (
                  <div key={v.id} className="rounded-2xl bg-white border border-slate-100 p-4 shadow-sm animate-fade-in">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                        <HomeIcon size={22} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-slate-900 truncate">{v.name}</h3>
                          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full text-brand-700 bg-brand-50">
                            {v.property_type === 'villa' ? 'Villa entière' : v.property_type === 'appartement' ? 'Appartement entier' : 'Studio entier'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {v.bedrooms} chambre{v.bedrooms > 1 ? 's' : ''} · loué en entier
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                            {formatFCFA(v.default_price || v.price_per_night)} / nuitée
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {v.amenities.map((a) => (
                            <span key={a} className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-full">
                              {a === 'wifi' ? <Wifi size={10} /> : <Waves size={10} />} {amenityLabel(a)}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => openEditRoom(v)}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-brand-700 active:scale-90 transition"
                          aria-label="Modifier"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(v.id)}
                          disabled={deletingId === v.id}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 hover:text-red-500 active:scale-90 transition disabled:opacity-40"
                          aria-label="Supprimer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {[...grouped.entries()].map(([etab, rooms]) => (
            <div key={etab}>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2 px-1">
                <Building2 size={16} className="text-brand-700" /> {etab}
                <span className="text-xs font-normal text-slate-400">
                  ({rooms.filter((r) => r.room_kind === 'clim').length} clim. · {rooms.filter((r) => r.room_kind === 'ventilo').length} ventil.)
                </span>
              </h2>
              <div className="space-y-3 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 lg:space-y-0">
                {rooms.map((v) => (
                  <div key={v.id} className="rounded-2xl bg-white border border-slate-100 p-4 shadow-sm animate-fade-in">
                    <div className="flex items-start gap-3">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        v.room_kind === 'clim' ? 'bg-sky-50 text-sky-600' : 'bg-amber-50 text-amber-600'
                      }`}>
                        {v.room_kind === 'clim' ? <Snowflake size={22} /> : <Fan size={22} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-slate-900 truncate">{v.name}</h3>
                          <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                            v.room_kind === 'clim' ? 'text-sky-700 bg-sky-50' : 'text-amber-700 bg-amber-50'
                          }`}>
                            {v.room_kind === 'clim' ? 'Climatisée' : 'Ventilée'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                            {formatFCFA(v.default_price || v.price_per_night)} / nuit
                          </span>
                          {v.passe_temps_price != null && v.passe_temps_price > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Wallet size={11} /> {formatFCFA(v.passe_temps_price)} passe-temps
                            </span>
                          )}
                        </div>
                        {(v.wifi_code || v.amenities.length > 0) && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {v.wifi_code && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-full">
                                <Wifi size={10} /> Wi-Fi
                              </span>
                            )}
                            {v.amenities.filter((a) => a !== 'wifi' && a !== 'climatisation').map((a) => (
                              <span key={a} className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-full">
                                {amenityLabel(a)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => openEditRoom(v)}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-brand-700 active:scale-90 transition"
                          aria-label="Modifier"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(v.id)}
                          disabled={deletingId === v.id}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 hover:text-red-500 active:scale-90 transition disabled:opacity-40"
                          aria-label="Supprimer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Choix du type d'ajout ---- */}
      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Nouveau logement"
      >
        <div className="pt-1 space-y-3">
          <p className="text-sm text-slate-500 mb-2">Qu'avez-vous à louer ?</p>
          <BigChoice
            icon={<BedDouble size={26} />}
            label="Auberge (Chambres)"
            sub="Créez plusieurs chambres d'un coup : climatisation, prix nuitée et passe-temps, Wi-Fi, piscine"
            onClick={() => {
              setAddOpen(false);
              openWizard();
            }}
          />
          <BigChoice
            icon={<HomeIcon size={26} />}
            label="Villa / Appartement (Logement entier)"
            sub="Un logement complet loué en entier, avec son prix par nuitée"
            onClick={() => {
              setAddOpen(false);
              openVillaForm();
            }}
          />
        </div>
      </BottomSheet>

      {/* ---- Assistant auberge en 4 étapes ---- */}
      <BottomSheet
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title="Nouvelle auberge"
      >
        <div className="pt-1">
          {/* Barre de progression */}
          <div className="flex items-center gap-1.5 mb-5">
            {wizardSteps.map((s, i) => (
              <div key={s} className="flex-1">
                <div className={`h-2 rounded-full transition ${i <= wizardStep ? 'bg-brand-600' : 'bg-slate-200'}`} />
                <p className={`text-[10px] mt-1 font-semibold ${i === wizardStep ? 'text-brand-700' : 'text-slate-400'}`}>
                  {i + 1}. {s}
                </p>
              </div>
            ))}
          </div>

          {wizardStep === 0 && (
            <div className="space-y-5">
              <Field label="Nom de votre établissement" hint="ex: Auberge Teranga">
                <input
                  type="text"
                  autoFocus
                  placeholder="ex: Auberge Teranga"
                  value={wizard.etablissement}
                  onChange={(e) => setWizard({ ...wizard, etablissement: e.target.value })}
                  className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-lg font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                />
              </Field>
              <div>
                <p className="text-lg font-bold text-slate-900 text-center">Combien de chambres avez-vous ?</p>
                <div className="flex items-center justify-center gap-6 mt-5">
                  <button
                    type="button"
                    onClick={() => setWizard({ ...wizard, bedrooms: Math.max(1, wizard.bedrooms - 1), nbClim: Math.min(wizard.nbClim, Math.max(1, wizard.bedrooms - 1)) })}
                    className="w-20 h-20 rounded-3xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 shadow-sm active:scale-90 active:bg-slate-100 transition"
                    aria-label="Moins"
                  >
                    <Minus size={32} />
                  </button>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={wizard.bedrooms}
                    onChange={(e) => {
                      const n = parseInt(e.target.value.replace(/\D/g, ''), 10) || 1;
                      setWizard({ ...wizard, bedrooms: Math.min(50, Math.max(1, n)), nbClim: Math.min(wizard.nbClim, Math.min(50, Math.max(1, n))) });
                    }}
                    className="w-24 h-20 rounded-2xl border-2 border-slate-200 bg-white text-center text-4xl font-black text-slate-900 outline-none transition focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={() => setWizard({ ...wizard, bedrooms: Math.min(50, wizard.bedrooms + 1), nbClim: Math.min(wizard.nbClim, wizard.bedrooms + 1) })}
                    className="w-20 h-20 rounded-3xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 shadow-sm active:scale-90 active:bg-slate-100 transition"
                    aria-label="Plus"
                  >
                    <Plus size={32} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {wizardStep === 1 && (
            <div>
              <p className="text-lg font-bold text-slate-900 text-center mb-6">Vos chambres sont-elles climatisées ?</p>
              <div className="space-y-3">
                <BigChoice
                  icon={<Snowflake size={26} />}
                  label="Toutes climatisées"
                  sub={`${wizard.bedrooms} chambre${wizard.bedrooms > 1 ? 's' : ''} avec climatiseur`}
                  active={wizard.climMode === 'all'}
                  onClick={() => setWizard({ ...wizard, climMode: 'all', nbClim: wizard.bedrooms })}
                />
                <BigChoice
                  icon={<Fan size={26} />}
                  label="Toutes ventilées (sans clim)"
                  sub="Ventilateurs seulement"
                  active={wizard.climMode === 'none'}
                  onClick={() => setWizard({ ...wizard, climMode: 'none', nbClim: 0 })}
                />
                <BigChoice
                  icon={<BedDouble size={26} />}
                  label="Les deux"
                  sub="Un mélange de climatisées et ventilées"
                  active={wizard.climMode === 'mixed'}
                  onClick={() => setWizard({ ...wizard, climMode: 'mixed', nbClim: Math.max(1, Math.min(wizard.nbClim, wizard.bedrooms - 1)) })}
                />
              </div>
              {wizard.climMode === 'mixed' && (
                <div className="mt-5 rounded-2xl bg-brand-50 border border-brand-100 p-4 animate-fade-in">
                  <p className="text-sm font-bold text-slate-800 text-center mb-3">Combien sont climatisées ?</p>
                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => setWizard({ ...wizard, nbClim: Math.max(1, wizard.nbClim - 1) })}
                      className="w-14 h-14 rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 active:scale-90 transition"
                      aria-label="Moins"
                    >
                      <Minus size={24} />
                    </button>
                    <span className="text-3xl font-black text-brand-700">{wizard.nbClim}</span>
                    <button
                      type="button"
                      onClick={() => setWizard({ ...wizard, nbClim: Math.min(wizard.bedrooms - 1, wizard.nbClim + 1) })}
                      className="w-14 h-14 rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 active:scale-90 transition"
                      aria-label="Plus"
                    >
                      <Plus size={24} />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 text-center mt-3">
                    {wizard.nbClim} climatisée{wizard.nbClim > 1 ? 's' : ''} · {nbVentilo} ventilée{nbVentilo > 1 ? 's' : ''}
                  </p>
                </div>
              )}
            </div>
          )}

          {wizardStep === 2 && (
            <div className="space-y-4">
              <p className="text-lg font-bold text-slate-900 text-center">Vos tarifs (FCFA)</p>
              {wizard.climMode !== 'none' && (
                <Field label="Prix nuitée — chambre climatisée (FCFA)">
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="ex: 15000"
                    value={wizard.priceClim}
                    onChange={(e) => setWizard({ ...wizard, priceClim: e.target.value.replace(/\D/g, '') })}
                    className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-xl font-bold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                  />
                </Field>
              )}
              {wizard.climMode !== 'all' && (
                <Field label="Prix nuitée — chambre ventilée (FCFA)">
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="ex: 8000"
                    value={wizard.priceVentilo}
                    onChange={(e) => setWizard({ ...wizard, priceVentilo: e.target.value.replace(/\D/g, '') })}
                    className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-xl font-bold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                  />
                </Field>
              )}
              <Field label="Prix passe-temps (FCFA) — facultatif" hint="Laissez vide si vous ne louez pas à l'heure. Ce tarif s'applique à toutes les chambres.">
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="ex: 5000"
                  value={wizard.pricePT}
                  onChange={(e) => setWizard({ ...wizard, pricePT: e.target.value.replace(/\D/g, '') })}
                  className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-xl font-bold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                />
              </Field>
              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 text-sm text-slate-600">
                <Wallet size={16} className="inline mr-1.5 -mt-0.5" />
                {wizard.bedrooms} chambre{wizard.bedrooms > 1 ? 's' : ''} seront créées automatiquement :
                {wizard.climMode === 'all' && ` ${wizard.bedrooms} climatisées à ${wizard.priceClim || '…'} FCFA`}
                {wizard.climMode === 'none' && ` ${wizard.bedrooms} ventilées à ${wizard.priceVentilo || '…'} FCFA`}
                {wizard.climMode === 'mixed' && ` ${wizard.nbClim} climatisées à ${wizard.priceClim || '…'} FCFA et ${nbVentilo} ventilées à ${wizard.priceVentilo || '…'} FCFA`}
                {ptPrice > 0 ? `, toutes à ${wizard.pricePT} FCFA en passe-temps` : ''}.
              </div>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="space-y-5">
              <div>
                <p className="flex items-center gap-2 text-base font-bold text-slate-900 mb-3">
                  <Waves size={20} className="text-sky-500" /> Piscine ?
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <BigYesNo label="Oui" active={wizard.pool === true} onClick={() => setWizard({ ...wizard, pool: true })} />
                  <BigYesNo label="Non" active={wizard.pool === false} onClick={() => setWizard({ ...wizard, pool: false })} />
                </div>
              </div>
              <div>
                <p className="flex items-center gap-2 text-base font-bold text-slate-900 mb-3">
                  <Wifi size={20} className="text-brand-600" /> Wi-Fi ?
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <BigYesNo label="Oui" active={wizard.wifi === true} onClick={() => setWizard({ ...wizard, wifi: true })} />
                  <BigYesNo label="Non" active={wizard.wifi === false} onClick={() => setWizard({ ...wizard, wifi: false })} />
                </div>
              </div>
              {wizard.wifi === true && (
                <Field label="Code Wi-Fi (nom du réseau et mot de passe)" hint="Il sera repris automatiquement dans chaque réservation">
                  <input
                    type="text"
                    placeholder="ex: SunuFiber / salam2024"
                    value={wizard.wifiCode}
                    onChange={(e) => setWizard({ ...wizard, wifiCode: e.target.value })}
                    className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-lg font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                  />
                </Field>
              )}
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
                  {error}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mt-6">
            <button
              type="button"
              onClick={() => (wizardStep === 0 ? setWizardOpen(false) : setWizardStep(wizardStep - 1))}
              disabled={saving}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-100 text-slate-700 py-4 text-base font-bold active:scale-[0.98] transition disabled:opacity-50"
            >
              <ChevronLeft size={20} /> {wizardStep === 0 ? 'Annuler' : 'Retour'}
            </button>
            {wizardStep < 3 ? (
              <button
                type="button"
                onClick={() => canNext() && setWizardStep(wizardStep + 1)}
                disabled={!canNext()}
                className="rounded-2xl bg-brand-700 text-white py-4 text-base font-bold active:scale-[0.98] transition disabled:opacity-40"
              >
                Continuer
              </button>
            ) : (
              <button
                type="button"
                onClick={finishWizard}
                disabled={saving || wizard.pool === null || wizard.wifi === null}
                className="rounded-2xl bg-emerald-600 text-white py-4 text-base font-bold active:scale-[0.98] transition disabled:opacity-40"
              >
                {saving ? 'Création…' : 'Terminer'}
              </button>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* ---- Formulaire villa / appartement entier ---- */}
      <BottomSheet
        open={villaOpen}
        onClose={() => setVillaOpen(false)}
        title="Villa / Appartement entier"
      >
        <div className="pt-1 space-y-4">
          <Field label="Nom du logement" hint="ex: Villa Almadies, Appartement Sacré-Cœur…">
            <input
              type="text"
              autoFocus
              placeholder="ex: Villa Almadies"
              value={villaForm.name}
              onChange={(e) => setVillaForm({ ...villaForm, name: e.target.value })}
              className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-lg font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
            />
          </Field>

          <div>
            <p className="text-sm font-semibold text-slate-700 mb-2">Type de logement</p>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['villa', 'Villa', <HomeIcon size={20} key="v" />],
                ['appartement', 'Appart.', <Building size={20} key="a" />],
                ['studio', 'Studio', <BedDouble size={20} key="s" />],
              ] as const).map(([val, label, icon]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setVillaForm({ ...villaForm, property_type: val })}
                  className={`flex flex-col items-center gap-1 py-3 rounded-xl text-sm font-bold transition active:scale-95 border-2 ${
                    villaForm.property_type === val
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {icon} {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-700 mb-2">Nombre de chambres</p>
            <div className="flex items-center justify-center gap-5">
              <button
                type="button"
                onClick={() => setVillaForm({ ...villaForm, bedrooms: Math.max(1, villaForm.bedrooms - 1) })}
                className="w-14 h-14 rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 active:scale-90 transition"
                aria-label="Moins"
              >
                <Minus size={24} />
              </button>
              <span className="text-3xl font-black text-brand-700 w-12 text-center">{villaForm.bedrooms}</span>
              <button
                type="button"
                onClick={() => setVillaForm({ ...villaForm, bedrooms: Math.min(20, villaForm.bedrooms + 1) })}
                className="w-14 h-14 rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center text-slate-600 active:scale-90 transition"
                aria-label="Plus"
              >
                <Plus size={24} />
              </button>
            </div>
          </div>

          <div>
            <p className="flex items-center gap-2 text-base font-bold text-slate-900 mb-2">
              <Snowflake size={20} className="text-sky-500" /> Climatisation ?
            </p>
            <div className="grid grid-cols-2 gap-3">
              <BigYesNo label="Oui" active={villaForm.clim === true} onClick={() => setVillaForm({ ...villaForm, clim: true })} />
              <BigYesNo label="Non" active={villaForm.clim === false} onClick={() => setVillaForm({ ...villaForm, clim: false })} />
            </div>
          </div>

          <div>
            <p className="flex items-center gap-2 text-base font-bold text-slate-900 mb-2">
              <Waves size={20} className="text-sky-500" /> Piscine ?
            </p>
            <div className="grid grid-cols-2 gap-3">
              <BigYesNo label="Oui" active={villaForm.pool === true} onClick={() => setVillaForm({ ...villaForm, pool: true })} />
              <BigYesNo label="Non" active={villaForm.pool === false} onClick={() => setVillaForm({ ...villaForm, pool: false })} />
            </div>
          </div>

          <div>
            <p className="flex items-center gap-2 text-base font-bold text-slate-900 mb-2">
              <Wifi size={20} className="text-brand-600" /> Wi-Fi ?
            </p>
            <div className="grid grid-cols-2 gap-3">
              <BigYesNo label="Oui" active={villaForm.wifi === true} onClick={() => setVillaForm({ ...villaForm, wifi: true })} />
              <BigYesNo label="Non" active={villaForm.wifi === false} onClick={() => setVillaForm({ ...villaForm, wifi: false })} />
            </div>
            {villaForm.wifi === true && (
              <div className="mt-3">
                <Field label="Code Wi-Fi" hint="Repris automatiquement dans chaque réservation">
                  <input
                    type="text"
                    placeholder="ex: SunuFiber / salam2024"
                    value={villaForm.wifiCode}
                    onChange={(e) => setVillaForm({ ...villaForm, wifiCode: e.target.value })}
                    className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3.5 text-lg font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
                  />
                </Field>
              </div>
            )}
          </div>

          <Field label="Prix par nuitée (FCFA)">
            <input
              type="tel"
              inputMode="numeric"
              placeholder="ex: 35000"
              value={villaForm.price}
              onChange={(e) => setVillaForm({ ...villaForm, price: e.target.value.replace(/\D/g, '') })}
              className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-xl font-bold text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white"
            />
          </Field>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}
          <Button onClick={saveVillaForm} disabled={saving}>
            {saving ? 'Création…' : 'Créer le logement'}
          </Button>
        </div>
      </BottomSheet>

      {/* ---- Édition rapide d'une unité ---- */}
      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Modifier le logement"
      >
        <div className="pt-1 space-y-4">
          <Field label="Nom">
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3.5 text-lg font-semibold text-slate-900 outline-none transition focus:border-brand-500 focus:bg-white"
            />
          </Field>
          <Field label="Prix par nuit (FCFA)">
            <input
              type="tel"
              inputMode="numeric"
              value={editForm.default_price}
              onChange={(e) => setEditForm({ ...editForm, default_price: e.target.value.replace(/\D/g, '') })}
              className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3.5 text-lg font-bold text-slate-900 outline-none transition focus:border-brand-500 focus:bg-white"
            />
          </Field>
          <Field label="Notes / Détails">
            <textarea
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white min-h-[70px]"
              placeholder="ex: Vue mer, à 5 min de la plage…"
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
            />
          </Field>
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}
          <Button onClick={saveEditRoom} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}

function BigChoice({
  icon,
  label,
  sub,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-4 rounded-2xl px-5 py-4 text-left transition active:scale-[0.98] border-2 bg-white text-slate-800 border-slate-200 hover:border-brand-300"
    >
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-slate-100">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-base font-bold">{label}</p>
        <p className="text-xs mt-0.5 text-slate-400">{sub}</p>
      </div>
    </button>
  );
}

function BigYesNo({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl py-5 text-lg font-black transition active:scale-[0.98] border-2 ${
        active
          ? label === 'Oui'
            ? 'bg-emerald-600 text-white border-emerald-600'
            : 'bg-slate-700 text-white border-slate-700'
          : 'bg-white text-slate-600 border-slate-200'
      }`}
    >
      {label}
    </button>
  );
}

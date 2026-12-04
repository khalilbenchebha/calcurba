import { useState } from "react";
import type {
  AllocationsInput,
  Inputs,
  ProfileResponse,
  RoadsInput,
} from "../types";
import { formatNumber } from "../format";
import { FieldGroup, NumberField, SelectField, Toggle } from "./Field";

interface InputPanelProps {
  inputs: Inputs;
  onChange: (inputs: Inputs) => void;
  profile: ProfileResponse | null;
  errors: Record<string, string>;
}

function updateAllocations(
  inputs: Inputs,
  patch: Partial<AllocationsInput>
): Inputs {
  return { ...inputs, allocations: { ...inputs.allocations, ...patch } };
}

export default function InputPanel({
  inputs,
  onChange,
  profile,
  errors,
}: InputPanelProps) {
  const [areaUnit, setAreaUnit] = useState<"m2" | "ha">("m2");
  const allocations = inputs.allocations;
  const roads = allocations.roads;

  const greenDefault = profile?.norms.green_space.value;
  const facilitiesDefault = profile?.norms.facilities.value;

  const setRoads = (patch: Partial<RoadsInput>) => {
    onChange(updateAllocations(inputs, { roads: { ...roads, ...patch } }));
  };

  const areaValue =
    areaUnit === "ha" ? inputs.site_area_m2 / 10_000 : inputs.site_area_m2;

  return (
    <div className="space-y-6">
      <FieldGroup
        title="Site et population"
        description="Les calculs utilisent le m², l'habitant et le logement comme unités canoniques."
      >
        <NumberField
          id="population"
          label="Population à loger"
          value={inputs.population}
          onChange={(value) => onChange({ ...inputs, population: value ?? 0 })}
          unit="hab."
          min={1}
          step={10}
          error={errors.population}
        />
        <NumberField
          id="tol"
          label="Taille moyenne des ménages (TOL)"
          value={inputs.tol}
          onChange={(value) => onChange({ ...inputs, tol: value ?? 0 })}
          unit="hab./log."
          min={0.1}
          step={0.1}
          hint="Nombre d'habitants par logement retenu pour le programme."
          error={errors.tol}
        />
        <div>
          <div className="mb-1 flex items-end justify-between gap-2">
            <label className="field-label mb-0" htmlFor="site_area">
              Surface du site
            </label>
            <div className="flex rounded-md border border-paper-300 bg-paper-50 p-0.5 text-[10px] font-medium">
              {(["m2", "ha"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  className={`rounded px-2 py-0.5 transition ${
                    areaUnit === unit
                      ? "bg-white text-ink-900 shadow-sm"
                      : "text-ink-400 hover:text-ink-700"
                  }`}
                  onClick={() => setAreaUnit(unit)}
                >
                  {unit === "m2" ? "m²" : "ha"}
                </button>
              ))}
            </div>
          </div>
          <NumberField
            id="site_area"
            label=""
            value={
              areaUnit === "ha"
                ? Number(areaValue.toFixed(4))
                : inputs.site_area_m2
            }
            onChange={(value) => {
              const next = value ?? 0;
              onChange({
                ...inputs,
                site_area_m2: areaUnit === "ha" ? next * 10_000 : next,
              });
            }}
            unit={areaUnit === "ha" ? "ha" : "m²"}
            min={0}
            step={areaUnit === "ha" ? 0.1 : 100}
            hint={`${formatNumber(inputs.site_area_m2, 0)} m² · ${formatNumber(
              inputs.site_area_m2 / 10_000,
              2
            )} ha`}
            error={errors.site_area_m2}
          />
        </div>
      </FieldGroup>

      <div className="divider" />

      <FieldGroup
        title="Densité et trame"
        description="COS et CES pilotent l'emprise, la surface de plancher et la hauteur moyenne."
      >
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id="cos"
            label="COS"
            value={inputs.cos}
            onChange={(value) => onChange({ ...inputs, cos: value ?? 0 })}
            step={0.05}
            min={0}
            error={errors.cos}
          />
          <NumberField
            id="ces"
            label="CES"
            value={inputs.ces}
            onChange={(value) => onChange({ ...inputs, ces: value ?? 0 })}
            step={0.01}
            min={0.01}
            max={1}
            error={errors.ces}
          />
        </div>
        <div className="rounded-lg bg-ink-50 px-3 py-2 text-[11px] text-ink-500">
          Niveaux moyens = COS / CES ={" "}
          <span className="num font-semibold text-ink-800">
            {inputs.ces > 0 ? formatNumber(inputs.cos / inputs.ces, 2) : "—"}
          </span>
        </div>
      </FieldGroup>

      <div className="divider" />

      <FieldGroup
        title="Normes et cohérence"
        description="Valeurs du profil Zucchelli ; elles peuvent être surchargées localement pour la démonstration."
      >
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id="green_norm"
            label="Espaces verts"
            value={inputs.green_m2_per_inhabitant}
            onChange={(value) =>
              onChange({ ...inputs, green_m2_per_inhabitant: value })
            }
            unit="m²/hab."
            step={0.5}
            min={0}
            allowEmpty
            placeholder={
              greenDefault !== undefined ? formatNumber(greenDefault, 1) : "norme"
            }
            hint="Vide = norme du profil"
            error={errors.green_m2_per_inhabitant}
          />
          <NumberField
            id="facilities_norm"
            label="Équipements"
            value={inputs.facilities_m2_per_inhabitant}
            onChange={(value) =>
              onChange({ ...inputs, facilities_m2_per_inhabitant: value })
            }
            unit="m²/hab."
            step={0.5}
            min={0}
            allowEmpty
            placeholder={
              facilitiesDefault !== undefined
                ? formatNumber(facilitiesDefault, 1)
                : "norme"
            }
            hint="Vide = norme du profil"
            error={errors.facilities_m2_per_inhabitant}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            id="green_mode"
            label="Espaces verts affectés"
            value={allocations.green_space.mode}
            options={[
              { value: "norm", label: "Appliquer la norme" },
              { value: "manual", label: "Saisir une surface" },
            ]}
            onChange={(mode) =>
              onChange(
                updateAllocations(inputs, {
                  green_space: { ...allocations.green_space, mode },
                })
              )
            }
          />
          {allocations.green_space.mode === "manual" ? (
            <NumberField
              id="green_manual"
              label="Surface affectée"
              value={allocations.green_space.manual_m2}
              onChange={(manual_m2) =>
                onChange(
                  updateAllocations(inputs, {
                    green_space: { ...allocations.green_space, manual_m2 },
                  })
                )
              }
              unit="m²"
              min={0}
              step={500}
              allowEmpty
              error={errors["allocations.green_space.manual_m2"]}
            />
          ) : (
            <div className="self-end rounded-lg bg-paper-50 px-3 py-2 text-[11px] text-ink-400">
              La surface requise est calculée automatiquement.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            id="facilities_mode"
            label="Équipements affectés"
            value={allocations.facilities.mode}
            options={[
              { value: "norm", label: "Appliquer la norme" },
              { value: "manual", label: "Saisir une surface" },
            ]}
            onChange={(mode) =>
              onChange(
                updateAllocations(inputs, {
                  facilities: { ...allocations.facilities, mode },
                })
              )
            }
          />
          {allocations.facilities.mode === "manual" ? (
            <NumberField
              id="facilities_manual"
              label="Surface affectée"
              value={allocations.facilities.manual_m2}
              onChange={(manual_m2) =>
                onChange(
                  updateAllocations(inputs, {
                    facilities: { ...allocations.facilities, manual_m2 },
                  })
                )
              }
              unit="m²"
              min={0}
              step={500}
              allowEmpty
              error={errors["allocations.facilities.manual_m2"]}
            />
          ) : (
            <div className="self-end rounded-lg bg-paper-50 px-3 py-2 text-[11px] text-ink-400">
              La surface requise est calculée automatiquement.
            </div>
          )}
        </div>
      </FieldGroup>

      <div className="divider" />

      <FieldGroup
        title="Voirie"
        description="La voirie est une affectation foncière. L'estimation sur trame est explicitement non normative."
      >
        <SelectField
          id="roads_mode"
          label="Mode de calcul"
          value={roads.mode}
          options={[
            { value: "manual", label: "Saisie manuelle" },
            { value: "ratio_of_site", label: "Ratio du site" },
            { value: "frame_grid", label: "Estimation sur trame" },
          ]}
          onChange={(mode) => setRoads({ mode })}
        />

        {roads.mode === "manual" ? (
          <NumberField
            id="roads_manual"
            label="Surface de voirie"
            value={roads.manual_m2}
            onChange={(manual_m2) => setRoads({ manual_m2 })}
            unit="m²"
            min={0}
            step={500}
            allowEmpty
            error={errors["allocations.roads.manual_m2"]}
          />
        ) : null}

        {roads.mode === "ratio_of_site" ? (
          <NumberField
            id="roads_ratio"
            label="Part du site"
            value={
              roads.ratio_of_site === null
                ? null
                : Number((roads.ratio_of_site * 100).toFixed(2))
            }
            onChange={(value) =>
              setRoads({
                ratio_of_site: value === null ? null : value / 100,
              })
            }
            unit="%"
            min={0}
            max={100}
            step={0.5}
            allowEmpty
            hint="Part de la surface du site affectée à la voirie."
            error={errors["allocations.roads.ratio_of_site"]}
          />
        ) : null}

        {roads.mode === "frame_grid" ? (
          <div className="grid grid-cols-3 gap-2">
            <NumberField
              id="block_width"
              label="Îlot largeur"
              value={roads.frame_grid?.block_width_m ?? null}
              onChange={(value) =>
                setRoads({
                  frame_grid: {
                    block_width_m: value ?? 0,
                    block_depth_m: roads.frame_grid?.block_depth_m ?? 0,
                    road_width_m: roads.frame_grid?.road_width_m ?? 0,
                    orientation_deg: roads.frame_grid?.orientation_deg ?? null,
                  },
                })
              }
              unit="m"
              min={1}
              error={errors["allocations.roads.frame_grid"]}
            />
            <NumberField
              id="block_depth"
              label="Îlot profondeur"
              value={roads.frame_grid?.block_depth_m ?? null}
              onChange={(value) =>
                setRoads({
                  frame_grid: {
                    block_width_m: roads.frame_grid?.block_width_m ?? 0,
                    block_depth_m: value ?? 0,
                    road_width_m: roads.frame_grid?.road_width_m ?? 0,
                    orientation_deg: roads.frame_grid?.orientation_deg ?? null,
                  },
                })
              }
              unit="m"
              min={1}
            />
            <NumberField
              id="road_width"
              label="Largeur voirie"
              value={roads.frame_grid?.road_width_m ?? null}
              onChange={(value) =>
                setRoads({
                  frame_grid: {
                    block_width_m: roads.frame_grid?.block_width_m ?? 0,
                    block_depth_m: roads.frame_grid?.block_depth_m ?? 0,
                    road_width_m: value ?? 0,
                    orientation_deg: roads.frame_grid?.orientation_deg ?? null,
                  },
                })
              }
              unit="m"
              min={1}
            />
          </div>
        ) : null}
      </FieldGroup>

      <div className="divider" />

      <FieldGroup
        title="Autres affectations"
        description="Équipements spécifiques, espaces publics ou réserves foncières complémentaires."
      >
        <Toggle
          id="other_enabled"
          label="Activer les autres affectations"
          checked={allocations.other.enabled}
          onChange={(enabled) =>
            onChange(
              updateAllocations(inputs, {
                other: { ...allocations.other, enabled },
              })
            )
          }
        />
        {allocations.other.enabled ? (
          <div className="space-y-2">
            {allocations.other.items.map((item, index) => (
              <div key={item.id} className="grid grid-cols-[1fr_100px_32px] gap-2">
                <input
                  className="field"
                  aria-label={`Libellé de l'affectation ${index + 1}`}
                  value={item.label}
                  placeholder="Ex. réserve foncière"
                  onChange={(event) => {
                    const items = allocations.other.items.map((current) =>
                      current.id === item.id
                        ? { ...current, label: event.target.value }
                        : current
                    );
                    onChange(
                      updateAllocations(inputs, {
                        other: { ...allocations.other, items },
                      })
                    );
                  }}
                />
                <input
                  className="field num"
                  aria-label={`Surface de ${item.label || "l'affectation"}`}
                  type="number"
                  min={0}
                  value={item.area_m2}
                  onChange={(event) => {
                    const area = Number(event.target.value);
                    const items = allocations.other.items.map((current) =>
                      current.id === item.id
                        ? { ...current, area_m2: Number.isFinite(area) ? area : 0 }
                        : current
                    );
                    onChange(
                      updateAllocations(inputs, {
                        other: { ...allocations.other, items },
                      })
                    );
                  }}
                />
                <button
                  type="button"
                  className="btn-ghost px-2 text-ink-400"
                  aria-label={`Supprimer ${item.label || "l'affectation"}`}
                  onClick={() =>
                    onChange(
                      updateAllocations(inputs, {
                        other: {
                          ...allocations.other,
                          items: allocations.other.items.filter(
                            (current) => current.id !== item.id
                          ),
                        },
                      })
                    )
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn-secondary w-full border-dashed py-1.5 text-xs"
              onClick={() => {
                const id =
                  typeof crypto !== "undefined" && "randomUUID" in crypto
                    ? crypto.randomUUID()
                    : `other-${Date.now()}`;
                onChange(
                  updateAllocations(inputs, {
                    other: {
                      ...allocations.other,
                      items: [
                        ...allocations.other.items,
                        { id, label: "Autre affectation", area_m2: 0 },
                      ],
                    },
                  })
                );
              }}
            >
              + Ajouter une affectation
            </button>
          </div>
        ) : null}
      </FieldGroup>
    </div>
  );
}

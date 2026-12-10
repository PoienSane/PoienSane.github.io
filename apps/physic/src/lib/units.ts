import units from "./unit_mapping.json";

export const ORDER = ["length", "sound", "light", "lens", "state", "density", "lever", "force", "speed", "pressure", "buoy", "work", "heat", "engine", "circuit", "ohm", "power", "home", "magnet", "info"];
export const GRADES = ["八上", "八下", "九上", "九下"];
export function unitsOfGrade(grade: string) {
  return (units as { key: string; name: string; hy: { grade: string; chapter: string }; rj: { grade: string; chapter: string } }[])
    .filter((u) => u.hy.grade === grade).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
}

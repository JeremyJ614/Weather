import "./select.css";

/** Dropdowns on the public pages open as a wheel (upgrade 10.4, owner's pick zzgx:0). */
export function selectWheels() {
  document.documentElement.dataset.selects = "wheel";
  return () => {
    delete document.documentElement.dataset.selects;
  };
}

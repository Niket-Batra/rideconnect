import { useContext } from "react";
import { ToastContext } from "./ToastContext";

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // Graceful fallback if used outside provider
    return (msg) => console.log("[Toast]", msg);
  }
  return context;
}

export default useToast;

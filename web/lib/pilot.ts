// Only fixed categories cross the network. No page URLs, search terms or IDs.
export const answers = {
  helpful: "Yes, I found what I needed",
  navigation: "I couldn’t find the right page",
  missing: "The data I needed was missing",
  unclear: "The comparison was confusing",
  mobile: "Something was hard to use",
};

const key = "datanepal.pilot";
export function sharing() {
  try {
    const browser = navigator as Navigator & { globalPrivacyControl?: boolean };
    return (
      navigator.doNotTrack !== "1" &&
      !browser.globalPrivacyControl &&
      sessionStorage.getItem(key) === "yes"
    );
  } catch {
    return false;
  }
}

export function setSharing(value: boolean) {
  try {
    if (value) sessionStorage.setItem(key, "yes");
    else sessionStorage.removeItem(key);
    if (!sharing()) sessionStorage.removeItem(key);
  } catch {
    return false;
  }
  return sharing();
}

export function pageGroup(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return "home";
  if (parts[0] === "np") {
    return ["country", "province", "district", "local"][parts.length - 1] ?? "other";
  }
  if (parts[0] === "indicators") return parts[1] ? "indicator" : "index";
  if (parts[0] === "compare" || parts[0] === "datasets") return parts[0];
  return "other";
}

export async function sendPilot(event: string) {
  try {
    const response = await fetch("/api/pilot", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "origin",
      redirect: "error",
      keepalive: true,
      headers: { "Content-Type": "text/plain" },
      body: pageGroup(location.pathname) + ":" + event,
      signal: AbortSignal.timeout(6000),
    });
    return response.status === 204;
  } catch {
    return false;
  }
}

export function countPilot(event: string) {
  if (sharing()) void sendPilot(event);
}

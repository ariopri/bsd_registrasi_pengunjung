import Cookies from "js-cookie";

export function getAuth() {
  const raw = Cookies.get("auth_data");
  if (!raw) return null;

  try {
    const data = JSON.parse(raw);
    if (data?.expired_at) {
      const now = Date.now();
      const exp = new Date(data.expired_at).getTime();
      if (Number.isFinite(exp) && now >= exp) {
        Cookies.remove("auth_data", { path: "/" });
        return null;
      }
    }
    if (!data?.token) return null;

    return data;
  } catch {
    Cookies.remove("auth_data", { path: "/" });
    return null;
  }
}

export function logout() {
  Cookies.remove("auth_data", { path: "/" });
}

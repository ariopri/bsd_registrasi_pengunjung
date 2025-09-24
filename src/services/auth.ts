import axios from "axios";

const webService = import.meta.env.VITE_API_BASE_URL;
const secretKey = import.meta.env.VITE_SECRET_KEY;

export function ApiLogin<T>(payload: T) {
  const url = webService + "auth/v2/login-petugas";
  const res = axios({
    method: "POST",
    data: payload,
    url: url,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": secretKey,
    },
  });
  return res;
}

import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
  timeout: 15000
});

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message;
    if (typeof message === "string" && message.length > 0) return message;
    if (!error.response) return "网络异常，请稍后再试";
  }
  return "操作失败，请稍后再试";
}

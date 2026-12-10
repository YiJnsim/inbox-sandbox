import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(1, "请填写姓名").max(50),
  email: z.string().trim().toLowerCase().email("邮箱格式不正确").max(200),
  password: z.string().min(8, "密码至少 8 位").max(72)
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("邮箱格式不正确").max(200),
  password: z.string().min(1, "请填写密码").max(72)
});

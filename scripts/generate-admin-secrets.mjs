import { randomBytes, scryptSync } from "node:crypto";

if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
  console.error("Bu skriptni oddiy terminalda ishga tushiring (PowerShell yoki Windows Terminal).");
  process.exit(1);
}

let password = "";
process.stdout.write("Yangi admin parolini kiriting (kamida 12 belgi; yozuv ekranda ko‘rinmaydi): ");
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding("utf8");

process.stdin.on("data", (chunk) => {
  for (const char of chunk) {
    if (char === "\u0003") {
      process.stdout.write("\nBekor qilindi.\n");
      process.exit(1);
    }
    if (char === "\r" || char === "\n") {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      if (password.length < 12 || password.length > 200) {
        process.stdout.write("Parol 12–200 belgi bo‘lishi kerak. Skriptni qayta ishga tushiring.\n");
        process.exit(1);
      }
      const salt = randomBytes(16).toString("hex");
      const hash = scryptSync(password, salt, 32).toString("hex");
      const sessionSecret = randomBytes(48).toString("hex");
      password = "";
      process.stdout.write("\nVercel Environment Variables uchun qiymatlar (faqat o‘zingizning Vercel loyihangizga kiriting):\n");
      process.stdout.write(`ADMIN_PASSWORD_HASH=${salt}:${hash}\n`);
      process.stdout.write(`ADMIN_SESSION_SECRET=${sessionSecret}\n`);
      process.stdout.write("\nBu qiymatlarni chatga yoki GitHub'ga yubormang.\n");
      process.exit(0);
    }
    if (char === "\u007f" || char === "\b") {
      password = password.slice(0, -1);
    } else if (char >= " " && char !== "\u007f") {
      password += char;
    }
  }
});

"use strict";
const fs = require("fs");
const path = require("path");
const { REST, Routes } = require("discord.js");
function definitions() {
  const dir = path.join(__dirname, "../commands");
  const commands = fs.readdirSync(dir).filter(f => f.endsWith(".js")).map(file => {
    const command = require(path.join(dir, file));
    if (!command.data?.toJSON) throw new Error(`${file} has no slash definition.`);
    return command.data.toJSON();
  });
  if (new Set(commands.map(c => c.name)).size !== commands.length) throw new Error("Duplicate slash command names.");
  return commands;
}
function scope(args, env = process.env) {
  const global = args.includes("--global"), guildIndex = args.indexOf("--guild");
  if (global && guildIndex !== -1) throw new Error("Choose --global or --guild, not both.");
  const guildId = global ? null : guildIndex !== -1 ? args[guildIndex + 1] : env.DISCORD_GUILD_ID || env.GUILD_ID || null;
  if (guildIndex !== -1 && (!guildId || guildId.startsWith("--"))) throw new Error("Provide a server ID after --guild.");
  if (guildId && !/^\d{17,20}$/.test(guildId)) throw new Error("The server ID must be a Discord server ID.");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--guild") { i++; continue; }
    if (!["--global", "--dry-run"].includes(args[i])) throw new Error(`Unknown argument: ${args[i]}`);
  }
  return guildId;
}
async function main(args = process.argv.slice(2)) {
  // Load the project's .env even when invoked from a different working directory.
  require("dotenv").config({ path: path.join(__dirname, "../.env") });
  const guildId = scope(args);
  const commands = definitions();
  if (args.includes("--dry-run")) {
    console.log(`Validated ${commands.length} slash commands. Scope: ${guildId ? "specified server" : "global"}. No Discord API write made.`);
    return;
  }
  const token = process.env.TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;
  if (!token) throw new Error("Set TOKEN (or DISCORD_TOKEN) in .env.");
  const rest = new REST({ version: "10" }).setToken(token);
  const applicationId = process.env.DISCORD_APPLICATION_ID || process.env.CLIENT_ID || process.env.APPLICATION_ID ||
    (await rest.get(Routes.oauth2CurrentApplication())).id;
  if (!/^\d{17,20}$/.test(applicationId || "")) throw new Error("Invalid Discord application ID.");
  const route = guildId ? Routes.applicationGuildCommands(applicationId, guildId) : Routes.applicationCommands(applicationId);
  await rest.put(route, { body: commands });
  console.log(`✅ Registered ${commands.length} commands ${guildId ? "in the specified server" : "globally"}.`);
}
if (require.main === module) main().catch(error => {
  console.error("Slash registration failed:", error.code || error.message);
  process.exitCode = 1;
});
module.exports = { definitions, scope, main };

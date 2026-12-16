"use strict";
// Run from the bot project after copying the updated files. This script only
// registers command definitions; it does not start the bot or modify game data.
try { require("dotenv").config(); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const fs = require("fs");
const path = require("path");
const { REST, Routes } = require("discord.js");
async function main() {
  const token = process.env.DISCORD_TOKEN || process.env.BOT_TOKEN || process.env.TOKEN;
  const applicationId = process.env.DISCORD_APPLICATION_ID || process.env.CLIENT_ID || process.env.APPLICATION_ID;
  const guildId = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  if (!token || !applicationId) throw new Error("Set DISCORD_TOKEN and DISCORD_APPLICATION_ID (or your existing TOKEN/CLIENT_ID variables).");
  const dir = path.join(__dirname, "../commands");
  const commands = fs.readdirSync(dir).filter(f=>f.endsWith(".js")).map(f=>require(path.join(dir,f)).data.toJSON());
  if (new Set(commands.map(c=>c.name)).size !== commands.length) throw new Error("Duplicate slash command names.");
  const rest = new REST({version:"10"}).setToken(token);
  const route = guildId ? Routes.applicationGuildCommands(applicationId,guildId) : Routes.applicationCommands(applicationId);
  await rest.put(route,{body:commands});
  console.log(`Registered ${commands.length} commands ${guildId ? "in the configured test server" : "globally"}.`);
}
main().catch(error=>{ console.error("Slash registration failed:", error.message);process.exitCode=1; });

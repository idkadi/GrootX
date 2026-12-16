"use strict";
const { SlashCommandBuilder, Collection, PermissionsBitField } = require("discord.js");

// Prefix commands and slash commands share one public dispatch contract.
// Native slash option schemas/handlers are retained. Legacy commands expose
// an optional arguments field with the same syntax as their prefix command.
module.exports = function commandRuntime(command, { legacy = false } = {}) {
  const prefixExecute = command.execute;
  if (typeof prefixExecute !== "function") return command;
  const nativeSlash = command.executeSlash || command.slashExecute || command.slash || prefixExecute;
  if (!command.data) {
    command.data = new SlashCommandBuilder().setName(command.name)
      .setDescription(`Use GrootX ${command.name}.`)
      .addStringOption(o => o.setName("arguments").setDescription("Arguments as in the prefix command; omit the command name."));
    if (["prefix", "setdrop"].includes(command.name)) command.data.setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator);
  }
  async function runSlash(interaction) {
    if (!legacy) return nativeSlash.call(command, interaction);
    if (!interaction.deferred && !interaction.replied) await interaction.deferReply();
    const text = interaction.options.getString("arguments") || "";
    const args = text.match(/"[^"]*"|'[^']*'|\S+/g)?.map(x => x.replace(/^(["'])(.*)\1$/, "$2")) || [];
    const users = new Collection();
    const channels = new Collection();
    const members = new Collection();
    for (const match of text.matchAll(/<@!?(\d+)>/g)) {
      const user = interaction.client.users.cache.get(match[1]) || await interaction.client.users.fetch(match[1]).catch(()=>null);
      if (user) users.set(user.id,user);
      const member = interaction.guild?.members.cache.get(match[1]);
      if (member) members.set(member.id,member);
    }
    for (const match of text.matchAll(/<#(\d+)>/g)) {
      const channel=interaction.guild?.channels.cache.get(match[1]);
      if (channel) channels.set(channel.id,channel);
    }
    const channel = interaction.channel;
    if (!channel) return interaction.editReply({content:"❌ This command needs an accessible channel."});
    if (["prefix", "setdrop"].includes(command.name) && (!interaction.guild || !interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator))) {
      return interaction.editReply({ content: "❌ This command requires Administrator permission in a server." });
    }
    let responded = false;
    const respond = async payload => {
      const value = typeof payload === "string" ? { content: payload } : payload;
      if (!responded) { responded = true; return interaction.editReply(value); }
      return interaction.followUp(value);
    };
    const channelContext = new Proxy(channel, { get(target, key) {
      if (key === "send") return respond;
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    }});
    const context = {
      id: interaction.id, author: interaction.user, client: interaction.client,
      member: interaction.member, guild: interaction.guild, guildId: interaction.guildId,
      channelId: interaction.channelId, channel: channelContext, createdTimestamp: interaction.createdTimestamp,
      content: `${command.name} ${text}`, mentions: {users,channels,members}, reply: respond
    };
    const result = await prefixExecute.call(command, context, args);
    if (!responded) await respond("✅ Command completed.");
    return result;
  }
  command.execute = async function(source, args = [], ...rest) {
    if (source?.isChatInputCommand?.()) return runSlash(source);
    return prefixExecute.call(command, source, args, ...rest);
  };
  command.executeSlash = command.slashExecute = command.slash = runSlash;
  command.run = command.execute;
  return command;
};

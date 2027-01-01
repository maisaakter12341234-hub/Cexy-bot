
const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const { createCanvas, loadImage } = require("canvas");

const JAPAN_BG =
  "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=1600&q=90&fit=crop";

async function downloadImage(url, file) {
  const res = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 20000
  });

  await fs.writeFile(file, Buffer.from(res.data));
  return loadImage(file);
}

async function getAvatar(api, id, file) {
  try {
    const info = await api.getUserInfo(id);
    const url =
      info?.[id]?.thumbSrc ||
      info?.[id]?.profilePicUrl;

    if (url) return await downloadImage(url, file);
  } catch (_) {}

  return downloadImage(
    `https://graph.facebook.com/${encodeURIComponent(id)}/picture?width=512&height=512`,
    file
  );
}

async function makeWelcomeCard(api, groupName, memberName, memberID) {
  const dir = path.join(__dirname, "cache");
  await fs.ensureDir(dir);

  const id = Date.now();
  const bgFile = path.join(dir, `bg_${id}.jpg`);
  const avatarFile = path.join(dir, `avatar_${id}.jpg`);
  const output = path.join(dir, `welcome_${id}.png`);

  try {
    const [bg, avatar] = await Promise.all([
      downloadImage(JAPAN_BG, bgFile),
      getAvatar(api, memberID, avatarFile)
    ]);

    const W = 1200;
    const H = 675;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");

    ctx.drawImage(bg, 0, 0, W, H);

    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, "rgba(0,0,0,0.20)");
    gradient.addColorStop(1, "rgba(0,0,0,0.80)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = "center";
    ctx.shadowColor = "#ff4fa3";
    ctx.shadowBlur = 25;
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 75px Arial";
    ctx.fillText("WELCOME", W / 2, 105);

    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffd6eb";
    ctx.font = "bold 35px Arial";

    let gName = String(groupName || "OUR GROUP");
    if (gName.length > 35) gName = gName.slice(0, 32) + "...";

    ctx.fillText(gName, W / 2, 165);

    const size = 220;
    const x = (W - size) / 2;
    const y = 205;

    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, y + size / 2, size / 2 + 9, 0, Math.PI * 2);
    ctx.strokeStyle = "#ff75bd";
    ctx.lineWidth = 10;
    ctx.shadowColor = "#ff75bd";
    ctx.shadowBlur = 25;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(W / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, x, y, size, size);
    ctx.restore();

    ctx.shadowColor = "#000";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 43px Arial";

    let name = String(memberName || "New Member");
    if (name.length > 25) name = name.slice(0, 22) + "...";

    ctx.fillText(name, W / 2, 495);

    ctx.shadowBlur = 8;
    ctx.fillStyle = "#ffb6d9";
    ctx.font = "bold 27px Arial";
    ctx.fillText("WELCOME TO THE GROUP", W / 2, 555);

    await fs.writeFile(output, canvas.toBuffer("image/png"));
    return output;
  } finally {
    await fs.remove(bgFile).catch(() => {});
    await fs.remove(avatarFile).catch(() => {});
  }
}

module.exports = {
  config: {
    name: "welcome",
    version: "10.0.0",
    author: "CEXY BOT",
    category: "events"
  },

  onStart: async ({ event, api, threadsData, usersData }) => {
    if (event.logMessageType !== "log:subscribe") return;

    const added = event.logMessageData?.addedParticipants || [];
    if (!added.length) return;

    const threadID = event.threadID;
    const botID = String(api.getCurrentUserID());

    const info = await api.getThreadInfo(threadID).catch(() => ({}));
    const saved = await threadsData.get(threadID).catch(() => ({}));

    const groupName =
      info.threadName ||
      saved?.threadName ||
      "OUR GROUP";

    for (const member of added) {
      const memberID = String(member.userFbId);

      // Bot নিজে add হলে
      if (memberID === botID) {
        await api.sendMessage(
          "💗 Thanks for adding me to your group!\n\nI'm CEXY BOT 🤖\nHappy to be here! Type help to see my commands. ✨",
          threadID
        );
        continue;
      }

      if (saved?.settings?.sendWelcomeMessage === false) continue;

      let memberName = member.fullName || "New Member";

      try {
        memberName =
          await usersData.getName(memberID) || memberName;
      } catch (_) {}

      let card;

      try {
        // আগে welcome text
        await api.sendMessage(
          `🌸 WELCOME TO THE FAMILY! 🌸

Hey ${memberName}! 💗

Welcome to ${groupName} 🎌

We're happy to have you here!
Enjoy your time with us and stay active. ✨

💜 Make friends • Have fun • Stay connected!`,
          threadID
        );

        // তারপর welcome picture
        card = await makeWelcomeCard(
          api,
          groupName,
          memberName,
          memberID
        );

        await api.sendMessage(
          {
            attachment: fs.createReadStream(card)
          },
          threadID
        );

      } catch (error) {
        console.error("[WELCOME ERROR]", error);
      } finally {
        if (card) {
          await fs.remove(card).catch(() => {});
        }
      }
    }
  }
};

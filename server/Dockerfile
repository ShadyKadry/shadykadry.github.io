FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY schedule.mjs reminders.mjs ./
USER node
CMD ["node", "reminders.mjs"]

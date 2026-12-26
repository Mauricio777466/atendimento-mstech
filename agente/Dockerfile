FROM node:20-alpine
WORKDIR /app
COPY package.json index.js conhecimento.md config.example.json ./
COPY config.json* ./
RUN [ -f config.json ] || cp config.example.json config.json
USER node
EXPOSE 3005
CMD ["node", "index.js"]

FROM node:18-slim
WORKDIR /app
COPY package*.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm ci && npm run postinstall
ENV PORT=8080
EXPOSE 8080
CMD ["npm", "start"]



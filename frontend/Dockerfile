# Build từ thư mục gốc của repo: docker build -f frontend/Dockerfile .
FROM node:24-bookworm-slim AS build

RUN corepack enable

WORKDIR /repo

# Yarn cần package.json của mọi workspace
COPY package.json yarn.lock .yarnrc.yml ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN yarn workspaces focus frontend

COPY frontend frontend

ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL

RUN yarn workspace frontend build

FROM nginx:1.30-alpine

COPY --from=build /repo/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

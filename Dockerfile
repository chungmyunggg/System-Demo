# Two stages. Node builds the static files; the finished image is just Caddy plus those
# files, so nothing at runtime needs Node or node_modules.
FROM node:20-alpine AS build

WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Deliberately no VITE_API_URL: src/lib/api.js defaults to the same origin, so one build
# works at any address. Setting it here would tie the image to one IP.
RUN npm run build

FROM caddy:2-alpine
COPY --from=build /build/dist /srv/capitalock

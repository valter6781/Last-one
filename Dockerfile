# Build the Rust game server, then ship it with the prebuilt web client in public/.
FROM rust:1-slim AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=build /src/target/release/last-one /app/last-one
COPY public /app/public
RUN mkdir -p /app/data
ENV PORT=10000
EXPOSE 10000
CMD ["/app/last-one"]

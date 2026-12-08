ARG BASE
FROM ${BASE}
USER root
COPY --chmod=755 claude /opt/claude
COPY --chown=node:node server.cjs /opt/ads-agent.cjs
USER node
WORKDIR /tmp
EXPOSE 8794
CMD ["node","/opt/ads-agent.cjs"]

FROM node:24-alpine
RUN apk add tzdata

USER node
WORKDIR /home/node

ADD --chown=node:node ./package.json .
RUN npm install
ADD --chown=node:node . .

RUN mkdir -p /home/node/data

ENV TZ=Europe/Berlin
ENV CHECKLIB_DATA=/home/node/data
ENV CHECKLIB_BACKUPDIR=/home/node/data/backup

ENV CHECKLIB_SECRETS=/home/node/data/.secrets
ENV CHECKLIBDB_NAME=library_info

ENV CHECKLIB_KEYFILE=server.key
ENV CHECKLIB_CERTFILE=server.crt

ENV LOGLEVEL=info

ENV NODE_EXTRA_CA_CERTS=/home/node/data/.secrets/lan-ca.crt

HEALTHCHECK --interval=50m --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "const r=require('https').get({hostname:'localhost',port:process.env.HTTPS_PORT||443,path:'/api/health',rejectUnauthorized:false},(res)=>process.exit(res.statusCode===200?0:1));r.on('error',()=>process.exit(1))"

CMD [ "node", "server.js" ]
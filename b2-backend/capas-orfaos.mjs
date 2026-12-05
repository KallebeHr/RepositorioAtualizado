// Manutenção: encontra (e, com --apply, apaga) imagens de capas no R2 que nenhum cantor ou
// estilo referencia mais. Por padrão só lista. Envios com menos de 1 hora são preservados.
//   node b2-backend/capas-orfaos.mjs            -> lista
//   node b2-backend/capas-orfaos.mjs --apply    -> apaga
// Precisa de b2-backend/.env.r2-v2 e de uma conta de serviço Firebase (somente leitura dos
// cadastros): FIREBASE_SERVICE_ACCOUNT_PATH ou FIREBASE_SERVICE_ACCOUNT_JSON.
import dotenv from 'dotenv'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3'
import { COVER_PREFIX, findOrphans, referencedCoverKeys } from './r2-covers.mjs'
import { r2Configuration } from './r2-v2-upload.mjs'
import { readFileSync } from 'node:fs'
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const directory = dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: join(directory, '.env.r2-v2'), override: true, quiet: true })
process.env.FIREBASE_PROJECT_ID ||= 'repertorio-cd75a'
const apply = process.argv.includes('--apply')
const config = r2Configuration(process.env), client = new S3Client(config)
try {
  const objects = []
  let token
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: config.bucket, Prefix: COVER_PREFIX + '/', ContinuationToken: token }))
    for (const item of page.Contents || []) objects.push({ key: item.Key, lastModified: item.LastModified })
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
  const account = process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) : process.env.FIREBASE_SERVICE_ACCOUNT_PATH ? JSON.parse(readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8')) : null
  if (account && account.project_id !== process.env.FIREBASE_PROJECT_ID) throw new Error('A conta de serviço pertence a outro projeto Firebase.')
  const db = getFirestore(initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID, credential: account ? cert(account) : applicationDefault() }, 'capas-orfaos'))
  const documents = []
  for (const name of ['cantoresV2', 'estilosV2']) (await db.collection(name).where('hasCover', '==', true).get()).forEach(item => documents.push(item.data()))
  const orphans = findOrphans({ objects, referenced: referencedCoverKeys(documents) })
  console.log(`${objects.length} arquivos em ${COVER_PREFIX}/, ${documents.length} cadastros com imagem, ${orphans.length} órfãos.`)
  orphans.forEach(key => console.log(' - ' + key))
  if (apply && orphans.length) {
    for (let i = 0; i < orphans.length; i += 1000) await client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: orphans.slice(i, i + 1000).map(Key => ({ Key })), Quiet: true } }))
    console.log('Órfãos apagados.')
  } else if (orphans.length) console.log('Nada foi apagado. Use --apply para remover.')
} finally { client.destroy() }

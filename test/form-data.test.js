const { MemoryStore }          = require('@fastify/session')
const { RequestFile, Response } = require('@itrocks/request-response')
const assert                   = require('node:assert/strict')
const { it }                   = require('node:test')
const { FastifyServer }        = require('../cjs/fastify')
const { fastifyDependsOn, parseFormData } = require('../cjs/fastify')

it('parses dotted fields and empty arrays in both form encodings and preserves multipart files', async () => {
	const requests = []
	const server = new FastifyServer({
		assetPath: process.cwd(),
		execute: async request => {
			requests.push(request.data)
			return new Response('ok')
		},
		favicon: '', frontScripts: [], host: '127.0.0.1', port: 0, scriptCalls: [],
		secret: 'a-secure-test-secret-with-32-characters', secure: 'auto', store: new MemoryStore()
	})
	try {
		const app = server.prepare()
		const url = '/save'
		const formHeaders = { 'content-type': 'application/x-www-form-urlencoded' }
		const form = 'crew%5B%5D=&crew.1.id=7&crew.1.active=0&crew.1.active=1'
			+ '&crew.1.notes%5B%5D=&emptyCrew%5B%5D=&note=%5B%5D'
		assert.equal((await app.inject({ headers: formHeaders, method: 'POST', payload: form, url })).statusCode, 200)
		assert.deepEqual(requests[0], {
			crew: [{ id: '7', active: ['0', '1'], notes: [] }],
			emptyCrew: [],
			note: '[]'
		})

		const uploads = [
			'--test', 'Content-Disposition: form-data; name="emptyCrew[]"', '', '',
			'--test', 'Content-Disposition: form-data; name="crew.1.attachment"; filename="test.txt"',
			'Content-Type: text/plain', '', 'file content',
			'--test', 'Content-Disposition: form-data; name="crew[]"', '', '',
			'--test--', ''
		].join('\r\n')
		const headers = { 'content-type': 'multipart/form-data; boundary=test' }
		assert.equal((await app.inject({ headers, method: 'POST', payload: uploads, url })).statusCode, 200)
		assert.deepEqual(requests[1], {
			crew: [{ attachment: new RequestFile('test.txt', Buffer.from('file content')) }],
			emptyCrew: []
		})

		const fields  = Array.from({ length: 1001 }, (_, index) => ['field' + index, String(index)])
		const payload = new URLSearchParams(fields).toString()
		assert.equal((await app.inject({ headers: formHeaders, method: 'POST', payload, url })).statusCode, 200)
		assert.deepEqual(requests[2], Object.fromEntries(fields))

		fastifyDependsOn({ parseFormData: data => ({ encoding: typeof data }) })
		assert.equal((await app.inject({ headers: formHeaders, method: 'POST', payload: form, url })).statusCode, 200)
		assert.equal((await app.inject({ headers, method: 'POST', payload: uploads, url })).statusCode, 200)
		assert.deepEqual(requests.slice(3), [{ encoding: 'string' }, { encoding: 'object' }])
	}
	finally {
		fastifyDependsOn({ parseFormData })
		await server.stop()
	}
})

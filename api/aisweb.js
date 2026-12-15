export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');

    try {
        const queryString = new URLSearchParams(req.query).toString();
        if (!queryString) {
            return res.status(400).json({ error: 'Parâmetros de consulta são obrigatórios' });
        }

        const targetUrl = `https://aisweb.decea.mil.br/api/?${queryString}`;

        const response = await fetch(targetUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'application/xml, text/xml, */*'
            },
            signal: AbortSignal.timeout(10000)
        });

        const text = await response.text();
        res.status(response.status);
        res.setHeader('Content-Type', response.headers.get('content-type') || 'application/xml; charset=utf-8');

        if (response.ok) {
            res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
        } else {
            res.setHeader('Cache-Control', 'no-store');
        }

        return res.send(text);
    } catch (error) {
        return res.status(502).json({ error: 'Falha ao consultar AISWEB via proxy' });
    }
}

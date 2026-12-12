export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

    try {
        const { path, ...rest } = req.query;
        if (!path) {
            return res.status(400).json({ error: 'Parâmetro path é obrigatório' });
        }

        const cleanPath = String(path).replace(/^\/+/, '');
        const params = new URLSearchParams(rest);
        const queryString = params.toString();
        const targetUrl = queryString
            ? `https://api-redemet.decea.mil.br/${cleanPath}?${queryString}`
            : `https://api-redemet.decea.mil.br/${cleanPath}`;

        const response = await fetch(targetUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'application/json, text/plain, */*'
            }
        });

        const text = await response.text();
        res.status(response.status);
        res.setHeader('Content-Type', response.headers.get('content-type') || 'application/json; charset=utf-8');
        return res.send(text);
    } catch (error) {
        return res.status(502).json({ error: 'Falha ao consultar REDEMET via proxy' });
    }
}

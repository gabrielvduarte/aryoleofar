import { readFile, truncate } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { createCanvas } from '@napi-rs/canvas';
import { incluir } from '../logica/cadastro/incluir/incluir.js';

const caminho = fileURLToPath(new URL('../cadastros.txt', import.meta.url));
const caminhoExcel = fileURLToPath(new URL('../db/CADCLI.xlsx', import.meta.url));

// O ExcelJS usa Calibri 11 como fonte padrão ao gravar a planilha.
// A largura do arquivo XLSX é expressa em dígitos da fonte padrão.
// Em Calibri 11 a 96 dpi, cada dígito ocupa cerca de 7 pixels.
function criarMedidor(planilha, linha, coluna) {
    const largura = coluna.width ?? planilha.properties.defaultColWidth;
    // Se o XLSX não tiver largura explícita, estimar a coluna padrão em 64 px.
    const pixels = largura == null ? 64 : Math.round(largura * 7);
    const celula = linha.getCell(coluna.number);
    const fonte = celula.font ?? {};
    const contexto = createCanvas(1, 1).getContext('2d');
    const tamanho = (fonte.size ?? 11) * 96 / 72;
    const estilo = fonte.italic ? 'italic ' : '';
    const peso = fonte.bold ? 'bold ' : '';
    contexto.font = `${estilo}${peso}${tamanho}px "${fonte.name ?? 'Calibri'}"`;

    // Reservar espaço para margens, grade e eventual recuo.
    const recuo = (celula.alignment?.indent ?? 0) * contexto.measureText('   ').width;
    const disponivel = coluna.hidden ? 0 : pixels - 5 - recuo;
    return texto => !texto || (texto.length <= 32767 &&
        contexto.measureText(texto).width <= disponivel);
}

function dividirCampo(texto, primeira, segunda, cabe) {
    if (!texto) return ['', ''];
    if (/[\r\n]/.test(texto)) {
        throw new Error(`Remova as quebras de linha de ${primeira} para exibir o texto em uma linha.`);
    }
    if (cabe[primeira](texto)) return [texto, ''];

    // Avança sem separar letras de seus acentos nem cortar emojis ao meio.
    const letras = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
    let inicio = '';
    for (const { segment } of letras.segment(texto)) {
        if (!cabe[primeira](inicio + segment)) break;
        inicio += segment;
    }
    const restante = texto.slice(inicio.length);
    if (!cabe[segunda](restante)) {
        throw new Error(`O texto não cabe em ${primeira} e ${segunda}. Aumente a largura das colunas ou reduza o texto. O TXT foi mantido.`);
    }
    return [inicio, restante];
}

async function lerMedidas() {
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.readFile(caminhoExcel);
    const planilha = livro.worksheets[0];
    if (!planilha) throw new Error('Nenhuma planilha encontrada em CADCLI.xlsx.');

    // Mesma linha e mesmos cabeçalhos usados por incluirCadastro.
    let ultima = planilha.rowCount;
    while (ultima > 1 && !planilha.getRow(ultima).hasValues) ultima--;
    const proxima = planilha.getRow(ultima + 1);
    const pares = ['EMAIL1', 'EMAIL2', 'FONE1', 'FONE2', 'OBS', 'OBS_A'];
    const cabe = {};
    planilha.getRow(1).eachCell((celula, numero) => {
        const nome = celula.text.trim().toUpperCase();
        if (pares.includes(nome)) {
            cabe[nome] = criarMedidor(planilha, proxima, planilha.getColumn(numero));
        }
    });
    for (const nome of pares) {
        if (!cabe[nome]) throw new Error(`Coluna ausente no Excel: ${nome}.`);
    }
    return cabe;
}

async function lerEEnviar() {
    const texto = await readFile(caminho, 'utf8');
    if (!texto.trim()) return;
    const cliente = JSON.parse(texto);

    const iniciais = [
        cliente.nome, cliente.endereco, cliente.cidade, cliente.estado,
        cliente.cep, cliente.cgc, cliente.insc, cliente.inscm
    ];
    const campos = [...iniciais, cliente.email, cliente.fone, cliente.obs, cliente.etiq];
    if (campos.some(valor => typeof valor !== 'string') || !cliente.nome.trim()) {
        throw new Error('Confira o nome e os 12 campos do TXT.');
    }

    // CODIGO é preenchido separadamente. Cada par ocupa sempre duas posições.
    const cabe = await lerMedidas();
    const dados = [
        ...iniciais,
        ...dividirCampo(cliente.email, 'EMAIL1', 'EMAIL2', cabe),
        ...dividirCampo(cliente.fone, 'FONE1', 'FONE2', cabe),
        ...dividirCampo(cliente.obs, 'OBS', 'OBS_A', cabe),
        cliente.etiq
    ];

    const codigo = await incluir(dados);
    if (codigo == null || codigo === false || codigo === '') {
        throw new Error('A inclusão não retornou um código.');
    }

    // Uma falha na limpeza não deve provocar uma segunda inclusão.
    try {
        await truncate(caminho, 0);
    } catch (erro) {
        console.error('Cadastro concluído, mas houve falha ao limpar o TXT:', erro.message);
    }
    return codigo;
}

try {
    const codigo = await lerEEnviar();
    if (codigo !== undefined) console.log(JSON.stringify({ codigo }));
} catch (erro) {
    console.log(JSON.stringify({ erro: erro.message }));
    process.exitCode = 1;
}

import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const caminho = fileURLToPath(new URL('../../../db/CADCLI.xlsx', import.meta.url));
const pastaContratos = fileURLToPath(new URL('../../CLI/', import.meta.url));
const campos = [
    'CODIGO', 'NOME', 'ENDERECO', 'CIDADE', 'ESTADO', 'CEP', 'CGC', 'INSC',
    'INSCM', 'EMAIL1', 'EMAIL2', 'FONE1', 'FONE2', 'OBS', 'OBS_A', 'ETIQ'
];

// O clique em Salvar cliente já confirmou o envio. Erros voltam para a tela.
export async function incluirCadastro(ncode, dado, { confirmar: publicarComContador } = {}) {
    if (!ncode) throw new Error('O código do cadastro não foi informado.');
    if (!Array.isArray(dado) || dado.length !== campos.length - 1) {
        throw new Error('O leitura.js deve enviar os 15 valores do cadastro.');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(caminho);
    const planilha = workbook.worksheets[0];
    if (!planilha) throw new Error('Nenhuma planilha encontrada em CADCLI.xlsx.');

    const colunas = {};
    planilha.getRow(1).eachCell((celula, numero) => {
        colunas[celula.text.trim().toUpperCase()] = numero;
    });
    const ausentes = campos.filter(campo => !colunas[campo]);
    if (ausentes.length) throw new Error('Campos ausentes no Excel: ' + ausentes.join(', '));

    const dados = { CODIGO: String(ncode) };
    campos.slice(1).forEach((campo, i) => { dados[campo] = dado[i] ?? ''; });

    const pastaBackup = path.join(path.dirname(caminho), 'backup');
    await fs.mkdir(pastaBackup, { recursive: true });
    await fs.copyFile(caminho, path.join(pastaBackup, `CADCLI-${Date.now()}.xlsx`));

    let numeroLinha = planilha.rowCount;
    while (numeroLinha > 1 && !planilha.getRow(numeroLinha).hasValues) numeroLinha--;
    const novaLinha = planilha.getRow(numeroLinha + 1);
    for (const campo of campos) novaLinha.getCell(colunas[campo]).value = dados[campo];

    // Preserva o TXT definitivo de sete campos do cliente e o backup do Excel.
    const conteudo = campos.slice(1, 8).map(campo => `${campo}: ${dados[campo]}`).join('\n');
    const txt = path.join(pastaContratos, `${dados.CODIGO}.txt`);
    await fs.mkdir(pastaContratos, { recursive: true });
    const temporario = path.join(path.dirname(caminho), `.CADCLI-${process.pid}-${Date.now()}.xlsx`);
    let txtCriado = false;
    try {
        await workbook.xlsx.writeFile(temporario);
        const arquivo = await fs.open(txt, 'wx');
        txtCriado = true;
        try {
            await arquivo.writeFile(conteudo, 'utf8');
        } finally {
            await arquivo.close();
        }
        const publicar = () => fs.rename(temporario, caminho);
        // Compatível também com a versão de incluir.js que coordena a gravação.
        if (typeof publicarComContador === 'function') await publicarComContador(publicar);
        else await publicar();
    } catch (erro) {
        if (txtCriado) await fs.unlink(txt).catch(() => {});
        if (erro.code === 'EEXIST') throw new Error(`Já existe um TXT para o código ${dados.CODIGO}. Confira a planilha.`);
        if (['EACCES', 'EPERM', 'EBUSY'].includes(erro.code)) {
            throw new Error('Feche o CADCLI.xlsx no Excel e confira a permissão de escrita nas pastas db e CLI.');
        }
        throw erro;
    } finally {
        await fs.unlink(temporario).catch(() => {});
    }
    return true;
}

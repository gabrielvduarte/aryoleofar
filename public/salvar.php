<?php
// O PHP e o leitura.js usam o mesmo TXT, uma ficha por vez.
const TXT = __DIR__ . '/../cadastros.txt';
const CAMPOS = [
    'nome', 'endereco', 'cidade', 'estado', 'cep', 'cgc',
    'insc', 'inscm', 'email', 'fone', 'obs', 'etiq'
];

header('Cache-Control: no-store');

function responder(array $resultado, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($resultado, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function lerPendente(): string
{
    if (!is_file(TXT)) return '';
    $texto = @file_get_contents(TXT);
    if ($texto === false) throw new RuntimeException('Não consegui ler cadastros.txt.');
    return trim($texto);
}

function gravarTxt(string $json): void
{
    $arquivo = @fopen(TXT, 'c+b');
    if (!$arquivo) throw new RuntimeException('Não consegui abrir cadastros.txt para gravação.');
    try {
        $linha = $json . PHP_EOL;
        if (@fwrite($arquivo, $linha) !== strlen($linha) ||
            !ftruncate($arquivo, strlen($linha)) || !fflush($arquivo)) {
            throw new RuntimeException('Falha ao gravar cadastros.txt. Confira o espaço em disco.');
        }
    } finally {
        fclose($arquivo);
    }
}

function executarLeitura(): string
{
    $leitor = __DIR__ . '/leitura.js';
    if (!is_file($leitor)) throw new RuntimeException('Falta o arquivo public/leitura.js.');
    if (!function_exists('proc_open')) throw new RuntimeException('O PHP precisa de proc_open habilitado.');

    // Equivale a executar node public/leitura.js na pasta do projeto.
    // Nenhum dado do formulário entra no comando.
    $node = getenv('NODE_BIN') ?: 'node';
    $canais = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['redirect', 1]];
    $processo = @proc_open([$node, $leitor], $canais, $pipes, dirname(__DIR__));
    if (!is_resource($processo)) throw new RuntimeException('O PHP não conseguiu iniciar o Node.js.');

    fclose($pipes[0]);
    $saida = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $status = proc_close($processo);

    // O leitor informa o código em JSON. Os outros módulos podem escrever mensagens.
    $resultado = null;
    foreach (array_reverse(explode("\n", (string) $saida)) as $linha) {
        $item = json_decode(trim($linha), true);
        if (isset($item['codigo']) || isset($item['erro'])) {
            $resultado = $item;
            break;
        }
    }
    if (isset($resultado['erro'])) throw new RuntimeException((string) $resultado['erro']);
    if ($status !== 0 || !is_scalar($resultado['codigo'] ?? null) || trim((string) $resultado['codigo']) === '') {
        if (str_contains($saida, 'ERR_MODULE_NOT_FOUND') || str_contains($saida, 'MODULE_NOT_FOUND')) {
            throw new RuntimeException('O Node não encontrou um módulo. Confira os nomes e caminhos dos arquivos importados pelo leitura.js e pelo incluir.js.');
        }
        throw new RuntimeException('O leitor não confirmou a gravação. Confira o CADCLI.xlsx antes de tentar de novo.');
    }
    return (string) $resultado['codigo'];
}

$metodo = $_SERVER['REQUEST_METHOD'];

// A tela está na porta 5500 e este PHP na 8000. O navegador consulta
// a permissão com OPTIONS antes de enviar o cabeçalho X-Cadastro.
$origem = $_SERVER['HTTP_ORIGIN'] ?? '';
$telas = ['http://localhost:5500', 'http://127.0.0.1:5500', 'http://[::1]:5500'];
header('Vary: Origin');
if (in_array($origem, $telas, true)) {
    header('Access-Control-Allow-Origin: ' . $origem);
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: X-Cadastro, Content-Type');
} elseif ($origem !== '' && $origem !== 'http://localhost:8000') {
    responder(['erro' => 'Abra a tela de cadastro na porta 5500 deste computador.'], 403);
}
if ($metodo === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($metodo === 'GET' && isset($_GET['status'])) {
    header('Content-Type: text/plain');
    exit('ary-cadastro-pronto');
}
if (($_SERVER['HTTP_X_CADASTRO'] ?? '') !== 'cliente') {
    responder(['erro' => 'Use a tela de cadastro na porta 5500 para acessar o salvar.php.'], 400);
}

// O bloqueio fica fora do TXT para o Node poder abri-lo e esvaziá-lo no Windows.
$trava = @fopen(__DIR__ . '/../cadastros.lock', 'c');
if (!$trava) responder(['erro' => 'Sem permissão de escrita na pasta do projeto.'], 500);
if (!flock($trava, LOCK_EX | LOCK_NB)) responder(['erro' => 'Já existe uma gravação em andamento. Aguarde.'], 409);

try {
    $anterior = lerPendente();
    $versao = $anterior === '' ? '' : hash('sha256', $anterior);
    if ($metodo === 'GET') {
        $pendente = $anterior === '' ? null : json_decode($anterior, true);
        if ($anterior !== '' && !isset($pendente['nome'])) {
            responder(['erro' => 'O TXT antigo não contém uma única ficha válida. Ele foi preservado.'], 409);
        }
        responder(['pendente' => $pendente, 'versao' => $versao]);
    }
    if ($metodo !== 'POST') responder(['erro' => 'Use Salvar cliente.'], 405);
    if ($versao !== ($_POST['versao'] ?? '')) {
        responder(['erro' => 'O cadastro pendente mudou em outra janela. Recarregue a página para conferir.'], 409);
    }

    $dados = [];
    foreach (CAMPOS as $campo) {
        $valor = $_POST[$campo] ?? '';
        $dados[$campo] = is_string($valor) ? $valor : '';
    }
    if (trim($dados['nome']) === '') responder(['erro' => 'Preencha o nome do cliente.'], 422);

    $json = json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    gravarTxt($json);
    $versao = hash('sha256', $json);
    $codigo = executarLeitura();
    $aviso = lerPendente() === '' ? '' : 'Cliente salvo. O TXT não foi limpo. Não reenvie o cadastro.';
    responder(['codigo' => $codigo, 'aviso' => $aviso]);
} catch (Throwable $erro) {
    responder(['erro' => $erro->getMessage(), 'versao' => $versao ?? ''], 500);
}
// O PHP libera o arquivo de bloqueio ao concluir a requisição.

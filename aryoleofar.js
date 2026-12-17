import { cancelarCadastro } from "./cadastro/cancelar/cancelarCadastro.js";
import { executar } from "./cadastro/alterar-ler/ler.js";
import { incluir } from "./cadastro/incluir/incluir.js";
import  readlineSync  from 'readline-sync';
import { iniciar } from "./M.I/utils.js"
import { consultarMercadoInterno } from "./M.I/consulta.js";


async function Execute(){


    
        var nome = "teste";
        var end = "rua teste, 4";
        var cid = "teste teste";
        var est = "teste, ts";
        var cep = "0198234";
        var cnpj = "298475093485";
        var insc = "29834754";
        var inscm = "20389823475";
        var email = "teste@gmailllllllllllllllllllllllllllllllllllllll";
        var fone = "596870598605986"
        var obs = "0398503875608456908405"
        var etiq = "-8409039586045860948560840"

        var dados = [nome, end, cid, est, cep, cnpj, insc,inscm, email, fone, obs, etiq];


        incluir(dados)
   /* console.log('\nEscolha qual opção deseja acessar: ');
    console.log('1. CADASTRO');
    console.log('2. MERCADO INTERNO');
    
    const option = readlineSync.question('\nOpção: ').trim();
    
    switch(option){
        case "1":
            console.log('<=========CADASTRO==========>');
            console.log('1. Inclusão');
            console.log('2. Ler/Alterar');
            console.log('3. Cancelar cadastro existente');

            const cad = readlineSync.question('\nOpção: ').trim();

            if(cad === "1"){
                incluir()
            }else if(cad === "2"){
                executar()
            }else{
                cancelarCadastro()
            }
            
        break;
        case "2":
            console.log('<=========MERCADO-INTERNO==========>');
            console.log('1. Inclusão');
            console.log('2. Ler/Alterar');
            
            const mi = readlineSync.question('\nOpção: ').trim();

            if(mi === "1"){
                iniciar()
            }else{
                consultarMercadoInterno()
            }
            
        break;
        
    }*/
    
}
Execute();
import { consultarCodigo } from "./cadastro/incluir/incluir.js";

$(document).ready(function(){

    $(".enviar").click(async function(event){

        event.preventDefault();

        try {

            var code = await consultarCodigo();

            $("#codigo").val(code);

            console.log(code);

        } catch (erro) {

            $("#aviso").text(erro.message);

            console.error(erro);

        }

    });

});
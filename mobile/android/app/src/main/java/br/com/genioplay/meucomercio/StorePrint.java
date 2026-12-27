package br.com.genioplay.meucomercio;
import android.print.PrintManager;
import android.content.Context;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "StorePrint")
public class StorePrint extends Plugin {
    @PluginMethod public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager printer=(PrintManager)getActivity().getSystemService(Context.PRINT_SERVICE);
                printer.print("Meu Comércio", getBridge().getWebView().createPrintDocumentAdapter("Meu Comércio"), null);
                call.resolve();
            } catch(Exception error) {
                call.reject("Impressão indisponível",error);
            }
        });
    }
}

package com.vrevium.hris.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.Contact;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI openAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("Vrevium HRIS API")
                        .version("1.0.0")
                        .description("Multi-tenant SaaS HR platform for Indian businesses")
                        .contact(new Contact()
                                .name("Vrevium")
                                .email("support@vrevium.com")));
    }
}
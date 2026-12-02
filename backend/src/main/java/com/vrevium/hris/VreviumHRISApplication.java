package com.vrevium.hris;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;

@SpringBootApplication(exclude = FlywayAutoConfiguration.class)
public class VreviumHRISApplication {

    public static void main(String[] args) {
        SpringApplication.run(VreviumHRISApplication.class, args);
    }
}